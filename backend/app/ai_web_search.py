import json
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

import httpx
from sqlalchemy.orm import Session

from .llm_service import _fetch_openai_compatible_models
from .models import AppSettings, CVProfile

SOURCE_3_KEY = "ai_web_search"
SOURCE_3_LABEL = "Source 2: Search API + Groq (Tavily / Serper)"
SOURCE_3_LOG_TAG = "[Source 2: Search API + Groq (Tavily / Serper)]"
DIAG_PREFIX = "[DIAG S3-SEARCH-GROQ]"

SEARCH_TIMEOUT_SECONDS = 15.0
GROQ_TIMEOUT_SECONDS = 15.0
SEARCH_MAX_RESULTS = 15

# In-memory TTL cache (18 hours) keyed by (normalized_query, normalized_location, search_provider)
AI_WEB_SEARCH_TTL_SECONDS = 18 * 3600
_AI_WEB_SEARCH_CACHE: Dict[Tuple[str, str, str], Dict[str, Any]] = {}

TRACKING_PARAM_PREFIXES = ("utm_",)
TRACKING_PARAM_EXACT = {
    "ref",
    "fbclid",
    "gclid",
    "mc_cid",
    "mc_eid",
    "trk",
    "trackingid",
    "src",
    "source",
    "igshid",
}

PRIVATE_OR_LOGIN_MARKERS = (
    "/login",
    "/signin",
    "/sign-in",
    "/log-in",
    "/auth/",
    "/oauth",
    "/uas/login",
    "accounts.google.com",
    "facebook.com/login",
    "indeed.com/account/login",
    "linkedin.com/login",
    "linkedin.com/checkpoint",
    "glassdoor.com/profile/login",
    "localhost",
    "127.0.0.1",
    "example.com",
)


def clean_and_validate_job_url(raw_url: str) -> str:
    """Strip tracking query params & trailing slash; reject broken or login-walled URLs."""
    url = str(raw_url or "").strip()
    if not url:
        return ""
    try:
        parsed = urlparse(url)
    except Exception:
        return ""

    if parsed.scheme not in ("http", "https") or not parsed.netloc or "." not in parsed.netloc:
        return ""

    low_full = url.lower()
    if any(marker in low_full for marker in PRIVATE_OR_LOGIN_MARKERS):
        return ""

    kept_params = []
    for k, v in parse_qsl(parsed.query, keep_blank_values=False):
        kl = k.lower()
        if kl in TRACKING_PARAM_EXACT or any(kl.startswith(p) for p in TRACKING_PARAM_PREFIXES):
            continue
        kept_params.append((k, v))

    clean_path = re.sub(r"/{2,}", "/", parsed.path or "").rstrip("/")
    clean_query = urlencode(kept_params, doseq=True)
    rebuilt = urlunparse((
        parsed.scheme.lower(),
        parsed.netloc.lower(),
        clean_path,
        "",
        clean_query,
        "",
    ))
    return rebuilt


def _extract_json_payload(raw_text: str) -> List[Dict[str, Any]]:
    """Robustly parse a JSON array (or object containing 'jobs') from LLM text output."""
    text = (raw_text or "").strip()
    if not text:
        return []
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)

    candidates = [text]
    arr_match = re.search(r"\[.*\]", text, re.DOTALL)
    if arr_match:
        candidates.append(arr_match.group(0))
    obj_match = re.search(r"\{.*\}", text, re.DOTALL)
    if obj_match:
        candidates.append(obj_match.group(0))

    for cand in candidates:
        try:
            parsed = json.loads(cand)
            if isinstance(parsed, list):
                return [x for x in parsed if isinstance(x, dict)]
            if isinstance(parsed, dict):
                for key in ("jobs", "listings", "results", "data"):
                    val = parsed.get(key)
                    if isinstance(val, list):
                        return [x for x in val if isinstance(x, dict)]
        except Exception:
            continue
    return []


def _get_cached_results(cache_key: Tuple[str, str, str]) -> Optional[List[Dict[str, Any]]]:
    entry = _AI_WEB_SEARCH_CACHE.get(cache_key)
    if not entry:
        return None
    if (time.time() - entry["ts"]) > AI_WEB_SEARCH_TTL_SECONDS:
        _AI_WEB_SEARCH_CACHE.pop(cache_key, None)
        return None
    return list(entry["jobs"])


def _set_cached_results(cache_key: Tuple[str, str, str], jobs: List[Dict[str, Any]]) -> None:
    _AI_WEB_SEARCH_CACHE[cache_key] = {
        "ts": time.time(),
        "jobs": list(jobs),
    }


def resolve_source_3_search_provider(cfg: AppSettings) -> Tuple[str, str]:
    """
    Resolve Search API provider (Serper or Tavily) from Source 3's dedicated key
    or backend environment variables (TAVILY_API_KEY / SERPER_API_KEY).
    """
    user_key = (getattr(cfg, "ai_web_search_api_key", "") or "").strip()
    if user_key:
        if user_key.lower().startswith("tvly-"):
            return "tavily", user_key
        return "serper", user_key

    env_tavily = (os.getenv("TAVILY_API_KEY") or "").strip()
    if env_tavily:
        return "tavily", env_tavily

    env_serper = (os.getenv("SERPER_API_KEY") or "").strip()
    if env_serper:
        return "serper", env_serper

    return "", ""


def _resolve_groq_api_key(cfg: AppSettings) -> str:
    """Resolve Groq API key from user's Groq LLM config or backend GROQ_API_KEY env."""
    if (getattr(cfg, "ai_provider", "") or "").strip().lower() == "groq":
        key = (getattr(cfg, "ai_api_key", "") or "").strip()
        if key:
            return key
    return (os.getenv("GROQ_API_KEY") or "").strip()


async def test_search_api_key(api_key: str) -> Dict[str, Any]:
    """Lightweight live validation for Serper or Tavily Search API key (10s timeout)."""
    trimmed = (api_key or "").strip()
    if not trimmed:
        return {"ok": False, "error": "Enter your Serper or Tavily Search API key."}

    provider = "tavily" if trimmed.lower().startswith("tvly-") else "serper"
    timeout = httpx.Timeout(10.0, connect=5.0, read=10.0)
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            if provider == "tavily":
                resp = await client.post(
                    "https://api.tavily.com/search",
                    json={"api_key": trimmed, "query": "software engineer jobs", "max_results": 1},
                )
            else:
                resp = await client.post(
                    "https://google.serper.dev/search",
                    headers={"X-API-KEY": trimmed, "Content-Type": "application/json"},
                    json={"q": "software engineer jobs", "num": 1},
                )
            if resp.status_code == 200:
                return {"ok": True, "provider": provider, "reply": f"{provider.upper()} Search API key is valid."}
            if resp.status_code == 429:
                return {"ok": False, "error": f"{provider.upper()} rate limit / quota exceeded (HTTP 429)."}
            return {"ok": False, "error": f"{provider.upper()} rejected key (HTTP {resp.status_code})."}
    except httpx.TimeoutException:
        return {"ok": False, "error": f"{provider.upper()} validation timed out."}
    except Exception as exc:
        return {"ok": False, "error": f"{provider.upper()} error: {type(exc).__name__}: {exc}"}


def _build_search_query(
    cfg: AppSettings,
    cvs: List[CVProfile],
    queries: List[str],
    location: str,
) -> str:
    """Build a concise search query from active Country, City, Field, and CV keywords."""
    loc = (location or "Pakistan").strip()
    active_block = (
        cfg.active_filter_block
        if getattr(cfg, "active_filter_block", "it") in ("it", "non_it")
        else "it"
    )
    parts: List[str] = []
    if queries and str(queries[0]).strip():
        raw_q = str(queries[0]).strip()
        if "/" in raw_q or "&" in raw_q:
            seg = [p.strip() for p in re.split(r"[/&]+", raw_q) if p.strip()]
            raw_q = seg[0] if seg else raw_q
        parts.append(raw_q)
    elif active_block == "non_it":
        field = (getattr(cfg, "non_it_effective_field", "") or getattr(cfg, "non_it_selected_field", "") or "Engineering").strip()
        parts.append(field)
    else:
        role = next((cv.target_role.strip() for cv in (cvs or []) if cv.target_role and cv.target_role.strip().lower() != "general it"), "")
        parts.append(role or "Software Engineer")

    base = " ".join(parts).strip()
    if "job" not in base.lower():
        base = f"{base} jobs"
    if loc and loc.lower() not in base.lower():
        base = f"{base} {loc}"
    return re.sub(r"\s+", " ", base).strip()


async def _call_search_api(
    provider: str,
    api_key: str,
    query_text: str,
    max_results: int = SEARCH_MAX_RESULTS,
) -> Tuple[List[Dict[str, str]], int, str]:
    """Step 1: Search API (Serper or Tavily) with strict 15s timeout."""
    timeout = httpx.Timeout(SEARCH_TIMEOUT_SECONDS, connect=6.0, read=SEARCH_TIMEOUT_SECONDS)
    async with httpx.AsyncClient(timeout=timeout) as client:
        if provider == "tavily":
            try:
                resp = await client.post(
                    "https://api.tavily.com/search",
                    json={
                        "api_key": api_key,
                        "query": query_text,
                        "search_depth": "basic",
                        "max_results": max_results,
                    },
                )
                if resp.status_code == 429:
                    return [], 429, "Tavily HTTP 429 rate limit exceeded"
                if resp.status_code != 200:
                    return [], resp.status_code, f"Tavily HTTP {resp.status_code}: {(resp.text or '')[:180]}"
                items = resp.json().get("results", []) or []
                cleaned = [
                    {
                        "title": str(x.get("title") or "").strip(),
                        "url": str(x.get("url") or "").strip(),
                        "snippet": str(x.get("content") or "").strip(),
                    }
                    for x in items
                    if isinstance(x, dict) and x.get("url")
                ]
                return cleaned[:max_results], 200, ""
            except httpx.TimeoutException:
                return [], 408, f"Tavily timeout after {SEARCH_TIMEOUT_SECONDS}s"
            except Exception as exc:
                return [], 0, f"Tavily error: {type(exc).__name__}: {exc}"

        # Serper
        try:
            resp = await client.post(
                "https://google.serper.dev/search",
                headers={"X-API-KEY": api_key, "Content-Type": "application/json"},
                json={"q": query_text, "num": max_results},
            )
            if resp.status_code == 429:
                return [], 429, "Serper HTTP 429 rate limit exceeded"
            if resp.status_code != 200:
                return [], resp.status_code, f"Serper HTTP {resp.status_code}: {(resp.text or '')[:180]}"
            items = resp.json().get("organic", []) or []
            cleaned = [
                {
                    "title": str(x.get("title") or "").strip(),
                    "url": str(x.get("link") or "").strip(),
                    "snippet": str(x.get("snippet") or "").strip(),
                }
                for x in items
                if isinstance(x, dict) and x.get("link")
            ]
            return cleaned[:max_results], 200, ""
        except httpx.TimeoutException:
            return [], 408, f"Serper timeout after {SEARCH_TIMEOUT_SECONDS}s"
        except Exception as exc:
            return [], 0, f"Serper error: {type(exc).__name__}: {exc}"


async def _extract_batch_with_groq(
    groq_api_key: str,
    snippets: List[Dict[str, str]],
    location: str,
    cv_summary: str,
    requested_model: str = "auto",
) -> Tuple[List[Dict[str, Any]], int, str]:
    """Step 2: Single-batch Groq JSON extraction with strict 15s timeout using live active Groq model discovery."""
    snippets_block = "\n".join(
        f"{idx + 1}. Title: {s['title'][:180]}\n   URL: {s['url']}\n   Snippet: {s['snippet'][:360]}"
        for idx, s in enumerate(snippets)
    )
    prompt = (
        f"Extract structured job listings from these web search results for {location}.\n"
        f"Candidate context: {cv_summary or 'General'}\n\n"
        f"SEARCH RESULTS:\n{snippets_block}\n\n"
        "Return STRICT JSON object with key `jobs` containing a list of job objects:\n"
        "{\n"
        '  "jobs": [\n'
        "    {\n"
        '      "title": "Exact job title",\n'
        '      "company": "Hiring company or job board name",\n'
        '      "location": "City, Country or Remote",\n'
        '      "url": "EXACT URL copied verbatim from the search results above",\n'
        '      "date_posted": "ISO date or relative date if shown in snippet, else null",\n'
        '      "deadline": "ISO date or deadline date if shown in snippet, else null",\n'
        '      "applicants_count": "Integer count ONLY if explicitly mentioned in snippet, else null",\n'
        '      "is_intern": true,\n'
        '      "snippet": "Concise 1-2 sentence summary of role and skills"\n'
        "    }\n"
        "  ]\n"
        "}\n"
        "Rules:\n"
        "- Extract every real job posting or public job-board listing.\n"
        "- NEVER invent URLs, deadlines, or applicants_count; set unknown fields to null.\n"
        "- Copy `url` verbatim from the provided list."
    )

    timeout = httpx.Timeout(GROQ_TIMEOUT_SECONDS, connect=6.0, read=GROQ_TIMEOUT_SECONDS)
    last_status = 0
    last_err = "Groq extraction failed."

    async with httpx.AsyncClient(timeout=timeout) as client:
        live_models = await _fetch_openai_compatible_models(
            client,
            "https://api.groq.com/openai/v1/models",
            groq_api_key,
            "groq",
        )
        candidates: List[str] = []
        req = (requested_model or "").strip()
        if req and req.lower() != "auto":
            candidates.append(req)
        for m in live_models:
            if m not in candidates:
                candidates.append(m)
        for fb in ("meta-llama/llama-4-scout-17b-16e-instruct", "llama-3.3-70b-versatile"):
            if fb not in candidates:
                candidates.append(fb)

        for model_name in candidates[:4]:
            try:
                resp = await client.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={
                        "Authorization": f"Bearer {groq_api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": model_name,
                        "messages": [
                            {
                                "role": "system",
                                "content": "You are a precise job-listing structured data extractor. Output valid JSON only.",
                            },
                            {"role": "user", "content": prompt},
                        ],
                        "temperature": 0.1,
                        "response_format": {"type": "json_object"},
                    },
                )
                last_status = resp.status_code
                if resp.status_code == 200:
                    content = (
                        resp.json()
                        .get("choices", [{}])[0]
                        .get("message", {})
                        .get("content", "")
                    )
                    return _extract_json_payload(content), 200, ""
                if resp.status_code == 429:
                    return [], 429, f"Groq HTTP 429 rate limit exceeded on {model_name}"
                last_err = f"Groq HTTP {resp.status_code} on {model_name}: {(resp.text or '')[:180]}"
            except httpx.TimeoutException:
                last_status = 408
                last_err = f"Groq ReadTimeout after {GROQ_TIMEOUT_SECONDS}s on {model_name}"
            except Exception as exc:
                last_err = f"Groq error on {model_name}: {type(exc).__name__}: {exc}"

    return [], last_status, last_err


async def fetch_source_3_ai_web_search(
    db: Session,
    user_id: int,
    cfg: AppSettings,
    cvs: List[CVProfile],
    queries: List[str],
    location: str,
    run_id: Optional[str] = None,
    max_results: int = SEARCH_MAX_RESULTS,
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """
    Source 3: Search API (Serper or Tavily, 15s timeout) + single-batch Groq JSON extraction (15s timeout).
    Fails gracefully if Search API or Groq key is missing/rate-limited without affecting Sources 1, 2, 4, or 5.
    """
    from .agent import clean_description_text, log_agent_event, make_source_job_id, normalize_job_url

    t0 = time.perf_counter()

    def _elapsed_ms() -> int:
        return int((time.perf_counter() - t0) * 1000)

    def _log(level: str, msg: str):
        log_agent_event(
            db,
            user_id,
            level,
            f"{SOURCE_3_LOG_TAG} {msg}",
            run_id=run_id,
            source_tag="source_3",
        )

    search_provider, search_api_key = resolve_source_3_search_provider(cfg)
    if not search_provider or not search_api_key:
        reason = "Skipped — Serper/Tavily Search API key is missing."
        _log("WARNING", f"{DIAG_PREFIX} {reason} | search_results=0 | groq_extracted=0 | elapsed_ms={_elapsed_ms()}")
        return [], {"status": "skipped", "reason": reason, "count": 0}

    groq_api_key = _resolve_groq_api_key(cfg)
    if not groq_api_key:
        reason = "Skipped — Groq API key is missing (configure Groq in LLM settings or GROQ_API_KEY env)."
        _log("WARNING", f"{DIAG_PREFIX} {reason} | search_results=0 | groq_extracted=0 | elapsed_ms={_elapsed_ms()}")
        return [], {"status": "skipped", "reason": reason, "count": 0}

    loc_clean = (location or "Pakistan").strip()
    search_query = _build_search_query(cfg, cvs, queries, loc_clean)
    cache_key = (search_query.lower(), loc_clean.lower(), search_provider)
    cached = _get_cached_results(cache_key)
    if cached is not None:
        _log(
            "INFO",
            f"{DIAG_PREFIX} [CACHE HIT] provider={search_provider} query='{search_query}' | search_results={len(cached)} | groq_extracted={len(cached)} | elapsed_ms={_elapsed_ms()}",
        )
        return cached, {"status": "ok", "count": len(cached), "search_provider": search_provider}

    # Step 1: Search API (Serper or Tavily, 15s timeout)
    fetch_limit = max(10, min(15, int(max_results or SEARCH_MAX_RESULTS)))
    raw_snippets, search_status, search_err = await _call_search_api(
        provider=search_provider,
        api_key=search_api_key,
        query_text=search_query,
        max_results=fetch_limit,
    )

    if search_status == 429:
        reason = f"{search_provider.upper()} rate limit exceeded (HTTP 429) — skipped gracefully."
        _log("WARNING", f"{DIAG_PREFIX} {reason} | search_results=0 | groq_extracted=0 | elapsed_ms={_elapsed_ms()}")
        return [], {"status": "quota_exceeded", "reason": reason, "count": 0}

    if search_status != 200 or not raw_snippets:
        reason = search_err or f"{search_provider.upper()} returned 0 results for '{search_query}'."
        _log("WARNING", f"{DIAG_PREFIX} provider={search_provider} query='{search_query}' | {reason} | search_results={len(raw_snippets)} | groq_extracted=0 | elapsed_ms={_elapsed_ms()}")
        return [], {"status": "ok" if search_status == 200 else "error", "reason": reason, "count": 0}

    # URL hygiene before sending batch to Groq
    valid_snippets: List[Dict[str, str]] = []
    seen_norm = set()
    for s in raw_snippets:
        clean_u = clean_and_validate_job_url(s.get("url", ""))
        norm_u = normalize_job_url(clean_u) if clean_u else ""
        if not clean_u or not norm_u or norm_u in seen_norm:
            continue
        seen_norm.add(norm_u)
        valid_snippets.append({
            "title": s.get("title", ""),
            "url": clean_u,
            "snippet": s.get("snippet", ""),
        })

    if not valid_snippets:
        _log("WARNING", f"{DIAG_PREFIX} provider={search_provider} query='{search_query}' | search_results={len(raw_snippets)} (0 valid public URLs) | groq_extracted=0 | elapsed_ms={_elapsed_ms()}")
        return [], {"status": "ok", "count": 0}

    # Step 2: Single-batch Groq JSON extraction (15s timeout)
    cv_summary = ", ".join(
        f"{cv.target_role} ({(cv.extracted_skills or '')[:80]})"
        for cv in (cvs or [])[:2]
        if cv.target_role or cv.extracted_skills
    )
    groq_model_pref = (
        (getattr(cfg, "ai_model", None) or "auto").strip()
        if (getattr(cfg, "ai_provider", "") or "").strip().lower() == "groq"
        else "auto"
    )
    extracted_items, groq_status, groq_err = await _extract_batch_with_groq(
        groq_api_key=groq_api_key,
        snippets=valid_snippets,
        location=loc_clean,
        cv_summary=cv_summary,
        requested_model=groq_model_pref,
    )

    if groq_status == 429:
        reason = "Groq rate limit exceeded (HTTP 429) — skipped Source 3 gracefully."
        _log("WARNING", f"{DIAG_PREFIX} {reason} | search_results={len(valid_snippets)} | groq_extracted=0 | elapsed_ms={_elapsed_ms()}")
        return [], {"status": "quota_exceeded", "reason": reason, "count": 0}

    if groq_status != 200:
        _log("ERROR", f"{DIAG_PREFIX} Groq extraction failed ({groq_err}) | search_results={len(valid_snippets)} | groq_extracted=0 | elapsed_ms={_elapsed_ms()}")
        return [], {"status": "error", "reason": groq_err, "count": 0}

    allowed_by_norm = {normalize_job_url(s["url"]): s["url"] for s in valid_snippets}
    all_jobs: List[Dict[str, Any]] = []
    seen_out = set()
    for item in extracted_items:
        title = str(item.get("title") or "").strip()
        company = str(item.get("company") or "Employer").strip()
        raw_link = str(item.get("url") or item.get("apply_link") or item.get("apply_url") or "").strip()
        clean_u = clean_and_validate_job_url(raw_link)
        norm_u = normalize_job_url(clean_u) if clean_u else ""
        canonical_url = allowed_by_norm.get(norm_u)
        if not title or not canonical_url or norm_u in seen_out:
            continue
        seen_out.add(norm_u)

        job_loc = str(item.get("location") or loc_clean).strip() or loc_clean
        date_posted = item.get("date_posted") or item.get("posted_date")
        posted_str = str(date_posted).strip() if date_posted not in (None, "", "null") else None
        deadline_raw = item.get("deadline")
        deadline_str = str(deadline_raw).strip() if deadline_raw not in (None, "", "null") else None
        applicants_raw = item.get("applicants_count")
        applicants_val = None
        if applicants_raw not in (None, "", "null"):
            try:
                num = int(str(applicants_raw).strip())
                if num > 0:
                    applicants_val = num
            except Exception:
                pass

        is_intern = bool(item.get("is_intern", False))
        snippet = clean_description_text(str(item.get("snippet") or item.get("description") or ""))
        if is_intern and "intern" not in title.lower() and "trainee" not in title.lower():
            snippet = f"Internship role. {snippet}".strip()

        job_rec: Dict[str, Any] = {
            "source_job_id": make_source_job_id(SOURCE_3_KEY, None, canonical_url, title, company),
            "title": title[:250],
            "company": company[:250],
            "location": job_loc[:250],
            "source": SOURCE_3_KEY,
            "source_label": SOURCE_3_LABEL,
            "apply_url": canonical_url,
            "posted_at": posted_str,
            "deadline": deadline_str,
            "description": snippet or f"{title} at {company} ({job_loc}). Extracted via {search_provider.upper()} + Groq.",
        }
        if applicants_val is not None:
            job_rec["applicants_count"] = applicants_val
        all_jobs.append(job_rec)

    if all_jobs:
        _set_cached_results(cache_key, all_jobs)

    elapsed = _elapsed_ms()
    _log(
        "SUCCESS" if all_jobs else "WARNING",
        f"{DIAG_PREFIX} provider={search_provider} query='{search_query}' | search_results={len(valid_snippets)} | groq_extracted={len(all_jobs)} | elapsed_ms={elapsed}",
    )
    return all_jobs, {
        "status": "ok",
        "count": len(all_jobs),
        "search_provider": search_provider,
        "search_results": len(valid_snippets),
        "groq_extracted": len(all_jobs),
        "elapsed_ms": elapsed,
    }
