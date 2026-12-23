import asyncio
import importlib
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx
from sqlalchemy.orm import Session

from .ai_web_search import _extract_json_payload, clean_and_validate_job_url
from .llm_service import call_llm
from .models import AppSettings, CVProfile, Job

SOURCE_4_KEY = "llm_web_search"
SOURCE_4_LABEL = "Source 3: Web Search + LLM (Groq)"
SOURCE_4_LOG_TAG = "[Source 3: Web Search + LLM (Groq)]"

# Target 25–35 unique valid jobs per scan with safe rate limiting & LLM batching
SOURCE_4_MIN_TARGET = 25
SOURCE_4_MAX_TARGET = 35
SOURCE_4_DDG_MAX_PER_QUERY = 20
SOURCE_4_DDG_DELAY_SECONDS = 1.5
SOURCE_4_LLM_BATCH_SIZE = 12

# In-memory TTL cache (18 hours) keyed by (cache_version, normalized_query, normalized_location, search_provider)
SOURCE_4_CACHE_VERSION = "v2"
LLM_WEB_SEARCH_TTL_SECONDS = 18 * 3600
_LLM_WEB_SEARCH_CACHE: Dict[Tuple[str, str, str, str], Dict[str, Any]] = {}

KNOWN_JOB_BOARDS = (
    "linkedin.com",
    "indeed.com",
    "pk.indeed.com",
    "rozee.pk",
    "mustakbil.com",
    "glassdoor.com",
    "bayt.com",
    "workable.com",
    "lever.co",
    "greenhouse.io",
    "ashbyhq.com",
    "wellfound.com",
    "brightspyre.com",
    "jobz.pk",
    "indeed.co",
)

NOISE_WORDS_TO_DROP = {
    "junior", "senior", "mid", "lead", "principal", "staff", "associate",
    "playwright", "selenium", "cypress", "postman", "pytest", "jest",
    "react", "angular", "vue", "nextjs", "django", "flask", "fastapi",
    "docker", "kubernetes", "aws", "azure", "gcp", "jira", "jenkins",
    "automation", "manual", "entry", "level", "fresh", "graduate",
}


def _get_cached_snippets(cache_key: Tuple[str, str, str, str]) -> Optional[List[Dict[str, str]]]:
    entry = _LLM_WEB_SEARCH_CACHE.get(cache_key)
    if not entry:
        return None
    if (time.time() - entry["ts"]) > LLM_WEB_SEARCH_TTL_SECONDS:
        _LLM_WEB_SEARCH_CACHE.pop(cache_key, None)
        return None
    return list(entry["snippets"])


def _set_cached_snippets(cache_key: Tuple[str, str, str, str], snippets: List[Dict[str, str]]) -> None:
    _LLM_WEB_SEARCH_CACHE[cache_key] = {
        "ts": time.time(),
        "snippets": list(snippets),
    }


def _resolve_search_provider(cfg: AppSettings) -> Tuple[str, str]:
    """
    Determine search backend:
      - Optional Tavily API key (settings.web_search_api_key starting with 'tvly-' or env TAVILY_API_KEY)
      - Optional Serper API key (settings.web_search_api_key non-empty or env SERPER_API_KEY)
      - Default: free DuckDuckGo ('ddgs' / 'duckduckgo_search') with zero extra key required.
    """
    user_key = (getattr(cfg, "web_search_api_key", "") or "").strip()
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

    return "duckduckgo", ""


def _simplify_term(raw_query: str, location: str) -> str:
    loc = (location or "Pakistan").strip()
    loc_lower = loc.lower()
    is_remote = "remote" in loc_lower or "worldwide" in loc_lower

    q = re.sub(r"\s+", " ", str(raw_query or "")).strip()
    if not is_remote and loc_lower:
        q = re.sub(rf"\b{re.escape(loc)}\b", "", q, flags=re.IGNORECASE).strip()
    q = re.sub(r"\bjobs?\b", "", q, flags=re.IGNORECASE).strip()
    q = re.sub(r"\bsoftware\s+quality\s+assurance\b", "SQA", q, flags=re.IGNORECASE)
    q = re.sub(r"\bquality\s+assurance\b", "QA", q, flags=re.IGNORECASE)
    q = re.sub(r"\s+", " ", q).strip()

    words = [w for w in re.split(r"[\s/,+-]+", q) if w]
    core_words = [w for w in words if w.lower() not in NOISE_WORDS_TO_DROP][:3]
    if not core_words:
        core_words = words[:2]
    return " ".join(core_words).strip()


def _build_query_plan(
    queries: List[str],
    cvs: List[CVProfile],
    location: str,
    active_filter_block: str = "it",
) -> Tuple[List[str], List[str]]:
    """
    Build 3–4 broad distinct primary queries + 2 broader fallback queries
    so Source 4 reliably reaches 25–35 unique jobs while staying relevant to CV/category/city.
    """
    loc = (location or "Pakistan").strip()
    loc_lower = loc.lower()
    is_remote = "remote" in loc_lower or "worldwide" in loc_lower
    loc_token = "remote" if is_remote else loc
    country_token = "remote" if is_remote else "Pakistan"

    primary: List[str] = []
    fallback: List[str] = []
    seen = set()

    def _add(target: List[str], q_str: str):
        clean = re.sub(r"\s+", " ", str(q_str or "")).strip()
        if clean and clean.lower() not in seen:
            seen.add(clean.lower())
            target.append(clean)

    # 1. Simplify user's resolved queries into concise primary queries
    for raw_q in (queries or []):
        core = _simplify_term(raw_q, loc)
        if core:
            _add(primary, f"{core} jobs {loc_token}")

    # 2. Fold in CV target roles if still under 4 primary queries
    for cv in (cvs or []):
        if len(primary) >= 4:
            break
        if cv.target_role:
            core = _simplify_term(cv.target_role, loc)
            if core:
                _add(primary, f"{core} jobs {loc_token}")

    # 3. Pad primary to 3–4 distinct broad queries matching IT / Non-IT block
    if active_filter_block == "it":
        it_primary_defaults = [
            f"SQA Engineer jobs {loc_token}",
            f"QA Intern jobs {country_token}",
            f"Software Engineer fresher {loc_token}",
            f"IT Intern jobs {loc_token}",
        ]
        for q in it_primary_defaults:
            if len(primary) >= 4:
                break
            _add(primary, q)

        it_fallback_defaults = [
            f"Software Quality Assurance {country_token}",
            f"Junior Developer remote {country_token}",
            f"Software Engineer jobs {country_token}",
            f"QA Automation Engineer {country_token}",
            f"IT Trainee Internship {loc_token}",
            f"Web Developer jobs {loc_token}",
        ]
        for q in it_fallback_defaults:
            if len(fallback) >= 5:
                break
            _add(fallback, q)
    else:
        base_core = _simplify_term(queries[0], loc) if queries else ""
        if base_core:
            _add(primary, f"{base_core} intern {loc_token}")
            _add(primary, f"{base_core} jobs {country_token}")
            _add(fallback, f"{base_core} trainee {country_token}")
            _add(fallback, f"{base_core} remote {country_token}")
            _add(fallback, f"{base_core} fresher {country_token}")

    return primary[:4], fallback[:5]


def _is_relevant_public_job_url(clean_url: str) -> bool:
    """Allow all major job boards, /careers, /jobs pages, and valid public HTTPS pages."""
    if not clean_url:
        return False
    low = clean_url.lower()
    if any(board in low for board in KNOWN_JOB_BOARDS):
        return True
    if any(seg in low for seg in ("/job", "/career", "/vacanc", "/opening", "/position", "/intern", "/apply")):
        return True
    return clean_url.startswith("http://") or clean_url.startswith("https://")


def _search_duckduckgo_sync(query_text: str, max_results: int = SOURCE_4_DDG_MAX_PER_QUERY) -> Tuple[List[Dict[str, str]], str, List[str]]:
    """
    Run DuckDuckGo/DDGS search in a worker thread across multiple backends
    (bing, google, yahoo, lite, html, auto). Skips relative redirect-only results
    and catches DDGSException gracefully so fallback backends/queries can run.
    """
    DDGS = None
    try:
        from ddgs import DDGS as _DDGS
        DDGS = _DDGS
    except Exception:
        try:
            _ddg_mod = importlib.import_module("duckduckgo_search")
            DDGS = getattr(_ddg_mod, "DDGS", None)
        except Exception:
            DDGS = None
    if DDGS is None:
        return [], "none", ["ddgs/duckduckgo_search not installed"]

    backends = ["bing", "lite", "yahoo", "html", "auto"]
    warnings: List[str] = []

    for backend in backends:
        try:
            with DDGS() as ddgs:
                try:
                    raw_iter = ddgs.text(query_text, max_results=max_results, backend=backend)
                except TypeError:
                    raw_iter = ddgs.text(query_text, max_results=max_results)

            raw_rows = list(raw_iter or [])
            parsed_rows: List[Dict[str, str]] = []
            seen_hrefs = set()
            for row in raw_rows:
                if not isinstance(row, dict):
                    continue
                href = str(row.get("href") or row.get("link") or row.get("url") or "").strip()
                title = str(row.get("title") or "").strip()
                body = str(row.get("body") or row.get("snippet") or "").strip()
                if not (href and title):
                    continue
                if not (href.startswith("http://") or href.startswith("https://")):
                    continue
                href_key = href.split("?", 1)[0].rstrip("/").lower()
                if href_key in seen_hrefs:
                    continue
                seen_hrefs.add(href_key)
                parsed_rows.append({"title": title, "url": href, "snippet": body})
                if len(parsed_rows) >= max_results:
                    break

            if parsed_rows:
                return parsed_rows, backend, warnings
            if raw_rows:
                warnings.append(f"backend={backend} returned {len(raw_rows)} non-HTTP/redirect links")
            else:
                warnings.append(f"backend={backend} returned 0 results")
        except Exception as exc:
            warnings.append(f"backend={backend} {type(exc).__name__}: {str(exc)[:90]}")
            continue

    return [], "none", warnings


async def _search_web_snippets(
    client: httpx.AsyncClient,
    provider: str,
    api_key: str,
    query_text: str,
    max_results: int = SOURCE_4_DDG_MAX_PER_QUERY,
) -> Tuple[List[Dict[str, str]], int, str, str]:
    """Step 1: Live Web Search returning (raw_snippets, http_status, backend_used, warning_or_error)."""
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
                return [], 429, "tavily", "Tavily HTTP 429 rate limit exceeded"
            if resp.status_code != 200:
                return [], resp.status_code, "tavily", f"Tavily HTTP {resp.status_code}: {(resp.text or '')[:180]}"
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
            return cleaned, 200, "tavily", ""
        except Exception as exc:
            return [], 0, "tavily", f"Tavily error: {type(exc).__name__}: {exc}"

    if provider == "serper":
        try:
            resp = await client.post(
                "https://google.serper.dev/search",
                headers={"X-API-KEY": api_key, "Content-Type": "application/json"},
                json={"q": query_text, "num": max_results},
            )
            if resp.status_code == 429:
                return [], 429, "serper", "Serper HTTP 429 rate limit exceeded"
            if resp.status_code != 200:
                return [], resp.status_code, "serper", f"Serper HTTP {resp.status_code}: {(resp.text or '')[:180]}"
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
            return cleaned, 200, "serper", ""
        except Exception as exc:
            return [], 0, "serper", f"Serper error: {type(exc).__name__}: {exc}"

    # Default: DuckDuckGo / DDGS multi-backend (free, no extra key required)
    items, backend_used, ddg_warnings = await asyncio.to_thread(_search_duckduckgo_sync, query_text, max_results)
    warn_summary = "; ".join(ddg_warnings[:3])
    if items:
        return items, 200, f"ddgs:{backend_used}", warn_summary
    status = 429 if "429" in warn_summary or "ratelimit" in warn_summary.lower() else 200
    return [], status, "ddgs:none", warn_summary


async def fetch_source_4_llm_web_search(
    db: Session,
    user_id: int,
    cfg: AppSettings,
    cvs: List[CVProfile],
    queries: List[str],
    location: str,
    run_id: Optional[str] = None,
    max_results: int = SOURCE_4_MAX_TARGET,
    force_refresh: bool = False,
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """
    Source 4: Technique 2 — Web Search Tool + Any Configured LLM.
    Targets 25–35 unique valid jobs per scan with:
      - 3–4 primary broad queries (max_results=15 each, 1.5s delay between DDG calls)
      - Auto-expand with 1–2 broader fallback queries if unique count < 25
      - Pre-LLM URL filtering & DB/cross-query deduplication (0 wasted tokens on duplicates)
      - Batched LLM extraction (12 snippets per call) & hard cap of 35 jobs per scan
      - 18-hour TTL cache (bypassable via force_refresh=True)
    """
    from .agent import (
        clean_description_text,
        log_agent_event,
        make_source_job_id,
        normalize_job_url,
    )

    def _log(level: str, msg: str):
        log_agent_event(
            db,
            user_id,
            level,
            f"{SOURCE_4_LOG_TAG} {msg}",
            run_id=run_id,
            source_tag="source_4",
        )

    funnel = {
        "raw_fetched": 0,
        "after_url_filter": 0,
        "after_dedup": 0,
        "llm_extracted": 0,
    }

    if not bool(getattr(cfg, "ai_enabled", False)):
        reason = "Skipped — LLM is disabled (Must be LLM enabled to use this source)."
        _log("WARNING", reason)
        return [], {"status": "skipped", "reason": reason, "funnel": funnel}

    llm_provider = (getattr(cfg, "ai_provider", "") or "groq").strip().lower()
    llm_api_key = (getattr(cfg, "ai_api_key", "") or "").strip()
    llm_model = (getattr(cfg, "ai_model", "") or "auto").strip()
    if llm_provider != "ollama" and not llm_api_key:
        reason = f"Skipped — API key is missing for {llm_provider.upper()}."
        _log("WARNING", reason)
        return [], {"status": "skipped", "reason": reason, "funnel": funnel}

    raw_block = str(getattr(cfg, "active_filter_block", "it") or "it")
    active_block = raw_block if raw_block in ("it", "non_it") else "it"
    loc_clean = (location or "Pakistan").strip()
    primary_queries, fallback_queries = _build_query_plan(queries, cvs, loc_clean, active_block)
    if not primary_queries:
        reason = "Skipped — no search queries resolved from active category/city/CV filters."
        _log("WARNING", reason)
        return [], {"status": "skipped", "reason": reason, "funnel": funnel}

    hard_cap = min(SOURCE_4_MAX_TARGET, max(SOURCE_4_MIN_TARGET, int(max_results or SOURCE_4_MAX_TARGET)))
    search_provider, search_api_key = _resolve_search_provider(cfg)

    # Pre-load existing DB normalized URLs BEFORE calling LLM so zero tokens are wasted on duplicates
    existing_db_urls = {
        normalize_job_url(r[0])
        for r in db.query(Job.apply_url).filter(Job.user_id == user_id).all()
        if r[0]
    }

    unique_snippets: List[Dict[str, str]] = []
    seen_norm_urls = set()
    live_ddg_calls = 0

    async def _run_query_list(
        client: httpx.AsyncClient,
        q_list: List[str],
        phase_label: str,
        snippet_cap: int,
    ) -> Tuple[List[Dict[str, str]], Optional[Dict[str, Any]]]:
        nonlocal live_ddg_calls
        newly_collected: List[Dict[str, str]] = []
        for q_text in q_list:
            if len(newly_collected) >= snippet_cap:
                break

            cache_key = (SOURCE_4_CACHE_VERSION, q_text.lower(), loc_clean.lower(), search_provider)
            cached_snips = None if force_refresh else _get_cached_snippets(cache_key)

            if cached_snips is not None:
                raw_snippets = cached_snips
                backend_used = f"{search_provider}:cache"
                warn_msg = ""
            else:
                if search_provider == "duckduckgo" and live_ddg_calls > 0:
                    await asyncio.sleep(SOURCE_4_DDG_DELAY_SECONDS)
                raw_snippets, search_status, backend_used, warn_msg = await _search_web_snippets(
                    client=client,
                    provider=search_provider,
                    api_key=search_api_key,
                    query_text=q_text,
                    max_results=SOURCE_4_DDG_MAX_PER_QUERY,
                )
                if search_provider == "duckduckgo":
                    live_ddg_calls += 1

                if search_status == 429:
                    reason = f"Search provider ({search_provider}) hit rate limit (HTTP 429) — stopped search gracefully."
                    _log("WARNING", reason)
                    return newly_collected, {"status": "quota_exceeded", "reason": reason, "funnel": funnel}

                if search_status != 200:
                    _log("WARNING", f"[{phase_label}] query='{q_text}' status={search_status} ({warn_msg}) — continuing.")
                    continue

                if raw_snippets:
                    _set_cached_snippets(cache_key, raw_snippets)

            raw_count = len(raw_snippets)
            funnel["raw_fetched"] += raw_count
            kept_url_count = 0
            added_dedup_count = 0

            for s in raw_snippets:
                clean_u = clean_and_validate_job_url(s.get("url", ""))
                if not clean_u or not _is_relevant_public_job_url(clean_u):
                    continue
                kept_url_count += 1
                funnel["after_url_filter"] += 1

                norm_u = normalize_job_url(clean_u)
                if not norm_u or norm_u in seen_norm_urls or norm_u in existing_db_urls:
                    continue
                seen_norm_urls.add(norm_u)
                item_obj = {
                    "title": s.get("title", "")[:180],
                    "url": clean_u,
                    "snippet": s.get("snippet", "")[:400],
                    "query": q_text,
                }
                unique_snippets.append(item_obj)
                newly_collected.append(item_obj)
                added_dedup_count += 1
                funnel["after_dedup"] += 1

            _log(
                "INFO",
                f"[{phase_label}] ({backend_used}) query='{q_text}' -> raw={raw_count}, url_kept={kept_url_count}, new_unique={added_dedup_count} (running_unique={len(unique_snippets)})",
            )
        return newly_collected, None

    cv_summary = ", ".join(
        f"{cv.target_role} ({(cv.extracted_skills or '')[:80]})"
        for cv in (cvs or [])[:2]
        if cv.target_role or cv.extracted_skills
    )
    all_jobs: List[Dict[str, Any]] = []
    seen_extracted_urls = set()

    async def _extract_snippets_in_batches(
        snippet_list: List[Dict[str, str]],
        phase_label: str,
    ) -> Optional[Dict[str, Any]]:
        if not snippet_list or len(all_jobs) >= hard_cap:
            return None
        llm_batches = [
            snippet_list[i : i + SOURCE_4_LLM_BATCH_SIZE]
            for i in range(0, len(snippet_list), SOURCE_4_LLM_BATCH_SIZE)
        ]
        _log(
            "INFO",
            f"[{phase_label}] Running batched {llm_provider.upper()} extraction: {len(snippet_list)} unique URLs in {len(llm_batches)} batch(es) of up to {SOURCE_4_LLM_BATCH_SIZE}.",
        )
        for b_idx, batch in enumerate(llm_batches, start=1):
            if len(all_jobs) >= hard_cap:
                break
            snippets_block = "\n".join(
                f"{idx + 1}. Title: {s['title']}\n   URL: {s['url']}\n   Snippet: {s['snippet']}"
                for idx, s in enumerate(batch)
            )
            extraction_prompt = (
                f"Extract job opportunities from these web search results for {loc_clean}.\n"
                f"Candidate context: {cv_summary or 'General'}\n\n"
                f"SEARCH RESULTS ({phase_label} Batch {b_idx}/{len(llm_batches)}):\n{snippets_block}\n\n"
                "Return STRICT JSON object with key `jobs` containing a list of extracted job objects:\n"
                '{\n'
                '  "jobs": [\n'
                '    {\n'
                '      "title": "Clean job title",\n'
                '      "company": "Hiring company name or Job Board name if multiple employers",\n'
                '      "location": "City, Country or Remote",\n'
                '      "apply_link": "EXACT URL copied from the search results above",\n'
                '      "posted_date": "ISO date or relative date if visible in snippet, else null",\n'
                '      "snippet": "Concise 1-2 sentence summary of the role"\n'
                '    }\n'
                '  ]\n'
                '}\n'
                "Rules:\n"
                "- Extract EVERY job posting and public job-board listing (Indeed, LinkedIn, Rozee, Glassdoor, Mustakbil, Bayt, BrightSpyre, Jobz, company careers pages) from the batch.\n"
                "- Only skip clearly unrelated blog posts, news articles, or tutorials.\n"
                "- NEVER invent URLs; copy apply_link verbatim from the provided URLs."
            )
            extracted: List[Dict[str, Any]] = []
            try:
                raw_llm_reply = await call_llm(
                    provider=llm_provider,
                    api_key=llm_api_key,
                    model=llm_model,
                    prompt=extraction_prompt,
                    system_instruction="You are a precise job-listing structured data extractor. Output valid JSON only.",
                    json_mode=True,
                )
                extracted = _extract_json_payload(raw_llm_reply)
            except Exception as llm_exc:
                err_str = str(llm_exc)
                if "429" in err_str or "quota" in err_str.lower() or "rate limit" in err_str.lower():
                    reason = f"{llm_provider.upper()} LLM hit rate limit (429) on {phase_label} batch {b_idx} — returning {len(all_jobs)} job(s) extracted so far."
                    _log("WARNING", reason)
                    funnel["llm_extracted"] = len(all_jobs)
                    return {"status": "quota_exceeded", "reason": reason, "funnel": funnel}
                _log("WARNING", f"{llm_provider.upper()} {phase_label} batch {b_idx} failed ({type(llm_exc).__name__}: {err_str[:160]}) — continuing.")

            allowed_norm_map = {normalize_job_url(s["url"]): s for s in batch if s.get("url")}
            for item in extracted:
                if len(all_jobs) >= hard_cap:
                    break
                title = str(item.get("title") or "").strip()
                company = str(item.get("company") or "Employer").strip()
                raw_link = str(item.get("apply_link") or item.get("apply_url") or item.get("url") or "").strip()
                clean_url = clean_and_validate_job_url(raw_link)
                norm_u = normalize_job_url(clean_url) if clean_url else ""
                matched_snip = allowed_norm_map.get(norm_u)
                if not title or not matched_snip or norm_u in seen_extracted_urls:
                    continue
                canonical_url = matched_snip["url"]
                seen_extracted_urls.add(norm_u)

                job_loc = str(item.get("location") or loc_clean).strip() or loc_clean
                posted_date = item.get("posted_date")
                posted_str = str(posted_date).strip() if posted_date else None
                snippet = clean_description_text(str(item.get("snippet") or item.get("description") or ""))
                all_jobs.append({
                    "source_job_id": make_source_job_id(SOURCE_4_KEY, None, canonical_url, title, company),
                    "title": title,
                    "company": company,
                    "location": job_loc,
                    "source": SOURCE_4_KEY,
                    "source_label": SOURCE_4_LABEL,
                    "apply_url": canonical_url,
                    "posted_at": posted_str,
                    "description": snippet or f"{title} at {company} ({job_loc}). Extracted via {search_provider} + {llm_provider.upper()}.",
                })

            # Backfill any verified job-board snippets in this batch that the LLM omitted
            for norm_u, snip in allowed_norm_map.items():
                if len(all_jobs) >= hard_cap:
                    break
                if norm_u in seen_extracted_urls:
                    continue
                low_u = snip["url"].lower()
                if not (
                    any(board in low_u for board in KNOWN_JOB_BOARDS)
                    or any(seg in low_u for seg in ("/job", "/career", "/vacanc", "/intern"))
                ):
                    continue
                seen_extracted_urls.add(norm_u)
                raw_title = (snip.get("title") or "").strip()
                clean_title = re.split(r"\s+[|–—-]\s+", raw_title)[0].strip() or raw_title
                host_label = re.sub(r"^https?://(?:www\.)?", "", low_u).split("/", 1)[0]
                all_jobs.append({
                    "source_job_id": make_source_job_id(SOURCE_4_KEY, None, snip["url"], clean_title, host_label),
                    "title": clean_title[:200],
                    "company": host_label,
                    "location": loc_clean,
                    "source": SOURCE_4_KEY,
                    "source_label": SOURCE_4_LABEL,
                    "apply_url": snip["url"],
                    "posted_at": None,
                    "description": clean_description_text(snip.get("snippet") or "")
                    or f"{clean_title} ({loc_clean}). Discovered via {search_provider}.",
                })
        return None

    async with httpx.AsyncClient(timeout=30.0) as client:
        # Step 1a: Primary 3–4 broad distinct queries
        primary_snippets, early_stop = await _run_query_list(client, primary_queries, "Primary", snippet_cap=hard_cap + 15)
        if early_stop is not None and not primary_snippets:
            return [], early_stop

        # Step 1b: Extract primary snippets via LLM first so we check actual llm_extracted count
        if primary_snippets:
            llm_stop = await _extract_snippets_in_batches(primary_snippets[: hard_cap + 12], "Primary")
            if llm_stop is not None:
                return all_jobs[:hard_cap], llm_stop

        # Step 2: Auto-expand with fallback queries AFTER LLM extraction if llm_extracted < 25
        if len(all_jobs) < SOURCE_4_MIN_TARGET and fallback_queries and early_stop is None:
            _log(
                "INFO",
                f"Extracted jobs ({len(all_jobs)}) < {SOURCE_4_MIN_TARGET} target — auto-expanding with fallback queries {fallback_queries}.",
            )
            # Run fallback queries in chunks of 2 so we stop as soon as we hit 25–35 extracted jobs
            for fb_start in range(0, len(fallback_queries), 2):
                if len(all_jobs) >= SOURCE_4_MIN_TARGET:
                    break
                fb_chunk = fallback_queries[fb_start : fb_start + 2]
                remaining_needed = max(12, (hard_cap - len(all_jobs)) + 10)
                fb_snippets, fb_stop = await _run_query_list(
                    client,
                    fb_chunk,
                    f"Fallback-{fb_start // 2 + 1}",
                    snippet_cap=remaining_needed,
                )
                if fb_snippets:
                    llm_stop = await _extract_snippets_in_batches(fb_snippets[:remaining_needed], f"Fallback-{fb_start // 2 + 1}")
                    if llm_stop is not None:
                        return all_jobs[:hard_cap], llm_stop
                if fb_stop is not None:
                    break

    if not unique_snippets:
        _log(
            "WARNING",
            f"Funnel: raw_fetched={funnel['raw_fetched']}, after_url_filter={funnel['after_url_filter']}, after_dedup=0, llm_extracted=0 (all URLs already in DB or 0 results).",
        )
        return [], {"status": "ok", "count": 0, "search_provider": search_provider, "funnel": funnel}

    all_jobs = all_jobs[:hard_cap]
    funnel["llm_extracted"] = len(all_jobs)
    return all_jobs, {
        "status": "ok",
        "count": len(all_jobs),
        "search_provider": search_provider,
        "funnel": funnel,
    }
