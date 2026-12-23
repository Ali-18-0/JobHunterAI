import asyncio
import json
import math
import re
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qsl, urlparse

from sqlalchemy.orm import Session

from .models import AppSettings, CVProfile

SOURCE_5_KEY = "jobspy_public"
SOURCE_5_LABEL = "Source 5: JobSpy Public (Indeed & Glassdoor)"
SOURCE_5_LOG_TAG = "[Source 5: JobSpy Public (Indeed & Glassdoor)]"
DIAG_PREFIX = "[DIAG S5-JOBSPY]"

JOBSPY_SITES = ("indeed", "glassdoor")
JOBSPY_INDEED_ONLY = ("indeed",)
JOBSPY_SITE_TIMEOUT_SECONDS = 25.0

JOBSPY_PASS1_RESULTS_WANTED = 30
JOBSPY_PASS1_HOURS_OLD = 168  # 7 days

JOBSPY_PASS2_RESULTS_WANTED = 30
JOBSPY_PASS2_HOURS_OLD = 336  # 14 days

JOBSPY_PASS3_RESULTS_WANTED = 40
JOBSPY_PASS3_HOURS_OLD = 720  # 30 days (Indeed only)

JOBSPY_MIN_TARGET = 20

# Overly strict qualifiers to strip during Pass 2/3 broad expansion
STRICT_NOISE_WORDS = {
    "senior", "sr", "lead", "principal", "staff", "mid", "entry", "level",
    "fresh", "graduate", "automation", "manual", "playwright", "selenium",
    "cypress", "postman", "react", "angular", "vue", "django", "flask",
    "fastapi", "docker", "kubernetes", "aws", "azure", "gcp", "full-time",
    "part-time", "paid", "unpaid", "regular",
}

# Country mapping for python-jobspy `country_indeed` parameter
COUNTRY_MAP = {
    "pakistan": "Pakistan",
    "karachi": "Pakistan",
    "lahore": "Pakistan",
    "islamabad": "Pakistan",
    "rawalpindi": "Pakistan",
    "faisalabad": "Pakistan",
    "multan": "Pakistan",
    "peshawar": "Pakistan",
    "quetta": "Pakistan",
    "sialkot": "Pakistan",
    "hyderabad": "Pakistan",
    "usa": "USA",
    "united states": "USA",
    "us": "USA",
    "uk": "UK",
    "united kingdom": "UK",
    "london": "UK",
    "canada": "Canada",
    "toronto": "Canada",
    "germany": "Germany",
    "berlin": "Germany",
    "uae": "United Arab Emirates",
    "united arab emirates": "United Arab Emirates",
    "dubai": "United Arab Emirates",
    "abu dhabi": "United Arab Emirates",
    "saudi arabia": "Saudi Arabia",
    "riyadh": "Saudi Arabia",
    "india": "India",
    "australia": "Australia",
    "singapore": "Singapore",
    "netherlands": "Netherlands",
    "france": "France",
    "ireland": "Ireland",
}


def _safe_str(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, float) and math.isnan(val):
        return ""
    text = str(val).strip()
    return "" if text.lower() in ("nan", "none", "nat") else text


def _parse_json_list_safe(raw_val: Any, default: List[str]) -> List[str]:
    if isinstance(raw_val, list):
        return [str(x).strip() for x in raw_val if str(x).strip()]
    if isinstance(raw_val, str) and raw_val.strip():
        try:
            parsed = json.loads(raw_val)
            if isinstance(parsed, list):
                return [str(x).strip() for x in parsed if str(x).strip()]
        except Exception:
            pass
    return list(default)


def _jobspy_dedup_url_key(url: str) -> str:
    """Normalize URL for JobSpy dedup while preserving job-identifier query params (e.g. Indeed ?jk=...)."""
    raw = str(url or "").strip()
    if not raw:
        return ""
    try:
        parsed = urlparse(raw)
        if parsed.scheme and parsed.netloc:
            clean_path = re.sub(r"/{2,}", "/", parsed.path or "").rstrip("/")
            id_params = [
                (k.lower(), v)
                for k, v in parse_qsl(parsed.query, keep_blank_values=False)
                if k.lower() in ("jk", "jobid", "joblistingid", "jl", "id")
            ]
            base = f"{parsed.scheme.lower()}://{parsed.netloc.lower()}{clean_path}"
            if id_params:
                suffix = "&".join(f"{k}={v}" for k, v in sorted(id_params))
                return f"{base}?{suffix}"
            return base
    except Exception:
        pass
    return raw.lower()


def _resolve_country_indeed(location: str, is_global_remote: bool) -> str:
    loc_low = (location or "").strip().lower()
    for token, country_name in COUNTRY_MAP.items():
        if re.search(rf"\b{re.escape(token)}\b", loc_low):
            return country_name
    if is_global_remote:
        return "USA"
    return "Pakistan"


def _strip_location_from_query(raw_q: str, location: str) -> str:
    q = re.sub(r"\s+", " ", str(raw_q or "")).strip()
    if location:
        q = re.sub(rf"\b{re.escape(location)}\b", "", q, flags=re.IGNORECASE).strip()
    q = re.sub(r"\b(?:pakistan|remote|worldwide|jobs?)\b", "", q, flags=re.IGNORECASE).strip()
    q = re.sub(r"\s+", " ", q).strip(" ,-/")
    return q


def _extract_core_field(raw_term: str) -> str:
    """Strip overly strict words/punctuation to get a clean, generic core field name."""
    cleaned = re.sub(r"[&/|]+", " ", str(raw_term or ""))
    words = [w for w in re.split(r"[\s,+-]+", cleaned) if w]
    core = [w for w in words if w.lower() not in STRICT_NOISE_WORDS][:2]
    if not core:
        core = words[:2]
    return " ".join(core).strip()


def _build_jobspy_stage_terms(
    cfg: AppSettings,
    cvs: List[CVProfile],
    queries: List[str],
    location: str,
) -> Tuple[List[str], List[str], List[str]]:
    """
    Build generic, field-agnostic query terms for all 3 fallback passes:
      - Pass 1 (Fast & Specific): Selected field + stage keywords (from filters & CV)
      - Pass 2 (Broad 14d): Core field name + generic level terms (intern, trainee, junior, fresher)
      - Pass 3 (Broadest 30d, Indeed-only): Core field & broadest level keywords for any field
    """
    active_block = (
        cfg.active_filter_block
        if getattr(cfg, "active_filter_block", "it") in ("it", "non_it")
        else "it"
    )

    pass1: List[str] = []
    pass2: List[str] = []
    pass3: List[str] = []
    seen_p1, seen_p2, seen_p3 = set(), set(), set()

    def _add(target: List[str], seen_set: set, term: str):
        clean = re.sub(r"\s+", " ", str(term or "")).strip()
        if clean and clean.lower() not in seen_set:
            seen_set.add(clean.lower())
            target.append(clean)

    # Determine selected field and stage preferences generically
    if active_block == "non_it":
        selected_field = (
            getattr(cfg, "non_it_effective_field", None)
            or getattr(cfg, "non_it_selected_field", None)
            or "Engineering"
        ).strip()
        non_it_lvls = _parse_json_list_safe(
            getattr(cfg, "non_it_role_levels", None), ["regular", "freshers_internships"]
        )
        wants_intern = "freshers_internships" in non_it_lvls or bool(getattr(cfg, "include_internships_trainee", True))
        wants_regular = "regular" in non_it_lvls or bool(getattr(cfg, "include_regular_jobs", True))
        core_field = _extract_core_field(selected_field) or selected_field
    else:
        it_opts = _parse_json_list_safe(getattr(cfg, "it_selected_options", None), ["it_all_jobs"])
        internships_only = it_opts == ["it_internships_freshers"]
        wants_intern = True
        wants_regular = not internships_only
        selected_field = ""
        for cv in (cvs or []):
            if cv.target_role and cv.target_role.strip().lower() != "general it":
                selected_field = _strip_location_from_query(cv.target_role, location)
                break
        if not selected_field:
            selected_field = "Software"
        core_field = _extract_core_field(selected_field) or "Software"

    # --- Pass 1: Specific field + stage terms from resolved global filter queries & CV ---
    for q in (queries or []):
        cleaned = _strip_location_from_query(q, location)
        if cleaned:
            _add(pass1, seen_p1, cleaned)

    if active_block == "non_it":
        if wants_intern:
            _add(pass1, seen_p1, f"{selected_field} Intern")
        if wants_regular:
            _add(pass1, seen_p1, selected_field)
    else:
        if wants_regular:
            _add(pass1, seen_p1, selected_field)
            _add(pass1, seen_p1, "Software Engineer")
        else:
            _add(pass1, seen_p1, f"{core_field} Intern")
            _add(pass1, seen_p1, "Software Intern")

    # --- Pass 2: Broad core field + generic level terms (intern, trainee, junior, fresher) ---
    if wants_intern and not wants_regular:
        _add(pass2, seen_p2, f"{core_field} intern")
        _add(pass2, seen_p2, f"{core_field} trainee")
        _add(pass2, seen_p2, f"{core_field} fresher")
        _add(pass2, seen_p2, f"{core_field} junior")
    else:
        _add(pass2, seen_p2, core_field)
        _add(pass2, seen_p2, f"{core_field} junior")
        _add(pass2, seen_p2, f"{core_field} intern")
        _add(pass2, seen_p2, f"{core_field} trainee")

    # Also add first word of multi-word fields (e.g. "Electrical Engineering" -> "Electrical", "Accounting & Finance" -> "Accounting")
    field_parts = [p for p in re.split(r"[\s&/,+-]+", core_field) if len(p) >= 3]
    short_root = field_parts[0] if field_parts else core_field

    # --- Pass 3: Broadest 30-day Indeed-only terms ---
    if wants_intern and not wants_regular:
        _add(pass3, seen_p3, f"{short_root} intern")
        _add(pass3, seen_p3, f"{short_root} trainee")
        _add(pass3, seen_p3, "intern")
        _add(pass3, seen_p3, "trainee")
    else:
        _add(pass3, seen_p3, core_field)
        _add(pass3, seen_p3, short_root)
        _add(pass3, seen_p3, f"{short_root} junior")
        _add(pass3, seen_p3, f"{short_root} intern")

    return pass1[:2], pass2[:3], pass3[:3]


def _scrape_single_site_sync(
    site: str,
    search_term: str,
    location: str,
    country_indeed: str,
    results_wanted: int,
    hours_old: int,
    is_remote: bool,
) -> List[Dict[str, Any]]:
    """Run python-jobspy synchronously for a single site (called inside asyncio.to_thread)."""
    from jobspy import scrape_jobs

    df = scrape_jobs(
        site_name=[site],
        search_term=search_term,
        location=location,
        results_wanted=results_wanted,
        hours_old=hours_old,
        country_indeed=country_indeed,
        is_remote=is_remote,
        verbose=0,
    )
    if df is None or getattr(df, "empty", True):
        return []
    return df.to_dict(orient="records")


async def fetch_jobspy_public(
    db: Session,
    user_id: int,
    cfg: AppSettings,
    cvs: List[CVProfile],
    queries: List[str],
    location: str,
    is_global_remote: bool = False,
    run_id: Optional[str] = None,
    max_results: int = 35,
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """
    Source 5: Zero-API, Zero-AI public job discovery via python-jobspy (Indeed + Glassdoor).
    Generic 3-stage dynamic fallback for ANY field (IT or Non-IT):
      - Pass 1: Selected city + selected field + stage keywords, hours_old=168 (7d), results_wanted=30 (Indeed + Glassdoor)
      - Pass 2 (if unique < 20): Country-level location, hours_old=336 (14d), core field + generic level terms (Indeed + Glassdoor)
      - Pass 3 (if still < 20): Country-level location, hours_old=720 (30d), results_wanted=40 on Indeed ONLY
    """
    from .agent import (
        clean_description_text,
        log_agent_event,
        make_source_job_id,
        normalize_job_fingerprint,
    )

    def _log(level: str, msg: str):
        log_agent_event(
            db,
            user_id,
            level,
            f"{SOURCE_5_LOG_TAG} {msg}",
            run_id=run_id,
            source_tag="source_5",
        )

    loc_clean = "Remote" if is_global_remote else (location or "Pakistan").strip()
    country_indeed = _resolve_country_indeed(loc_clean, is_global_remote)
    country_loc = "Remote" if is_global_remote else country_indeed
    pass1_terms, pass2_terms, pass3_terms = _build_jobspy_stage_terms(cfg, cvs, queries, loc_clean)

    if not pass1_terms:
        reason = "Skipped — no search terms resolved from active filters or CV."
        _log("WARNING", f"{DIAG_PREFIX} {reason}")
        return [], {"status": "skipped", "reason": reason, "count": 0}

    collected: List[Dict[str, Any]] = []
    seen_urls = set()
    seen_fps = set()
    total_raw_fetched = 0
    hard_cap = max(25, int(max_results or 35))

    async def _run_site_call(
        site: str,
        term: str,
        loc_param: str,
        country_param: str,
        results_wanted: int,
        hours_old: int,
        pass_label: str,
    ) -> Tuple[int, int]:
        try:
            rows = await asyncio.wait_for(
                asyncio.to_thread(
                    _scrape_single_site_sync,
                    site,
                    term,
                    loc_param,
                    country_param,
                    results_wanted,
                    hours_old,
                    is_global_remote,
                ),
                timeout=JOBSPY_SITE_TIMEOUT_SECONDS,
            )
        except asyncio.TimeoutError:
            _log(
                "WARNING",
                f"{DIAG_PREFIX} [{pass_label}] site={site} query='{term}' loc='{loc_param}' timed out after {JOBSPY_SITE_TIMEOUT_SECONDS}s — continuing seamlessly.",
            )
            return 0, 0
        except Exception as exc:
            _log(
                "WARNING",
                f"{DIAG_PREFIX} [{pass_label}] site={site} query='{term}' loc='{loc_param}' skipped gracefully ({type(exc).__name__}: {str(exc)[:140]}) — continuing.",
            )
            return 0, 0

        raw_cnt = len(rows)
        kept_cnt = 0
        for row in rows:
            if len(collected) >= hard_cap:
                break
            title = _safe_str(row.get("title"))
            company = _safe_str(row.get("company")) or f"{site.title()} Employer"
            apply_url = _safe_str(row.get("job_url_direct")) or _safe_str(row.get("job_url"))
            if not title or not apply_url:
                continue

            norm_u = _jobspy_dedup_url_key(apply_url)
            fp = normalize_job_fingerprint(title, company)
            if (norm_u and norm_u in seen_urls) or (fp and fp in seen_fps):
                continue
            if norm_u:
                seen_urls.add(norm_u)
            if fp:
                seen_fps.add(fp)

            job_loc = _safe_str(row.get("location")) or loc_param
            raw_date = row.get("date_posted")
            if isinstance(raw_date, datetime):
                posted_str = raw_date.strftime("%Y-%m-%d")
            else:
                posted_str = _safe_str(raw_date) or None

            raw_desc = _safe_str(row.get("description"))
            desc = (
                clean_description_text(raw_desc)
                if raw_desc
                else f"{title} at {company} ({job_loc}). Discovered via {site.title()} (JobSpy Public)."
            )

            collected.append({
                "source_job_id": make_source_job_id(SOURCE_5_KEY, _safe_str(row.get("id")) or None, apply_url, title, company),
                "title": title[:250],
                "company": company[:250],
                "location": job_loc[:250],
                "source": SOURCE_5_KEY,
                "source_label": SOURCE_5_LABEL,
                "apply_url": apply_url,
                "posted_at": posted_str,
                "description": desc,
            })
            kept_cnt += 1

        _log(
            "INFO",
            f"{DIAG_PREFIX} [{pass_label}] site={site} query='{term}' loc='{loc_param}' hours_old={hours_old} -> raw_fetched={raw_cnt}, kept_after_dedup={kept_cnt}, final_kept={len(collected)}",
        )
        return raw_cnt, kept_cnt

    async def _execute_pass(
        pass_label: str,
        terms: List[str],
        sites: Tuple[str, ...],
        loc_param: str,
        results_wanted: int,
        hours_old: int,
        stop_threshold: int,
    ) -> Tuple[int, int]:
        nonlocal total_raw_fetched
        pass_raw = 0
        pass_kept = 0
        for term in terms:
            if len(collected) >= stop_threshold or len(collected) >= hard_cap:
                break
            site_outcomes = await asyncio.gather(
                *(
                    _run_site_call(
                        site=site,
                        term=term,
                        loc_param=loc_param,
                        country_param=country_indeed,
                        results_wanted=results_wanted,
                        hours_old=hours_old,
                        pass_label=pass_label,
                    )
                    for site in sites
                )
            )
            for r_cnt, k_cnt in site_outcomes:
                pass_raw += r_cnt
                pass_kept += k_cnt
                total_raw_fetched += r_cnt
        _log(
            "INFO",
            f"{DIAG_PREFIX} [{pass_label} Summary] loc='{loc_param}' hours_old={hours_old} | raw_fetched={pass_raw}, kept_after_dedup={pass_kept}, final_kept={len(collected)}",
        )
        return pass_raw, pass_kept

    # --- PASS 1: Fast & Specific (city + field + stage, 7 days, Indeed + Glassdoor) ---
    await _execute_pass(
        pass_label="Pass-1-7d",
        terms=pass1_terms,
        sites=JOBSPY_SITES,
        loc_param=loc_clean,
        results_wanted=JOBSPY_PASS1_RESULTS_WANTED,
        hours_old=JOBSPY_PASS1_HOURS_OLD,
        stop_threshold=hard_cap,
    )

    # --- PASS 2: Country-Level Broad Fallback (14 days, core field + generic level terms, Indeed + Glassdoor) ---
    if len(collected) < JOBSPY_MIN_TARGET:
        _log(
            "INFO",
            f"{DIAG_PREFIX} Unique count ({len(collected)}) < {JOBSPY_MIN_TARGET} — expanding to Pass 2 (country='{country_loc}', hours_old={JOBSPY_PASS2_HOURS_OLD}, terms={pass2_terms}).",
        )
        await _execute_pass(
            pass_label="Pass-2-14d",
            terms=pass2_terms,
            sites=JOBSPY_SITES,
            loc_param=country_loc,
            results_wanted=JOBSPY_PASS2_RESULTS_WANTED,
            hours_old=JOBSPY_PASS2_HOURS_OLD,
            stop_threshold=JOBSPY_MIN_TARGET + 8,
        )

    # --- PASS 3: Deep 30-Day Fallback on INDEED ONLY (results_wanted=40, hours_old=720) ---
    if len(collected) < JOBSPY_MIN_TARGET:
        _log(
            "INFO",
            f"{DIAG_PREFIX} Unique count ({len(collected)}) still < {JOBSPY_MIN_TARGET} — expanding to Pass 3 on Indeed only (country='{country_loc}', hours_old={JOBSPY_PASS3_HOURS_OLD}, results_wanted={JOBSPY_PASS3_RESULTS_WANTED}, terms={pass3_terms}).",
        )
        await _execute_pass(
            pass_label="Pass-3-30d-IndeedOnly",
            terms=pass3_terms,
            sites=JOBSPY_INDEED_ONLY,
            loc_param=country_loc,
            results_wanted=JOBSPY_PASS3_RESULTS_WANTED,
            hours_old=JOBSPY_PASS3_HOURS_OLD,
            stop_threshold=JOBSPY_MIN_TARGET + 10,
        )

    final_jobs = collected[:hard_cap]
    _log(
        "SUCCESS" if final_jobs else "WARNING",
        f"{DIAG_PREFIX} Final Summary: pass1={pass1_terms} | loc='{loc_clean}' | country='{country_indeed}' | raw_fetched={total_raw_fetched}, kept_after_dedup={len(collected)}, final_kept={len(final_jobs)}",
    )
    return final_jobs, {
        "status": "ok",
        "count": len(final_jobs),
        "raw_fetched": total_raw_fetched,
        "kept_after_dedup": len(collected),
        "final_kept": len(final_jobs),
        "country_indeed": country_indeed,
    }
