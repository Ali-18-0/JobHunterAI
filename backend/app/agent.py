import asyncio
import hashlib
import json
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import List, Dict, Any, Optional
from urllib.parse import urlparse
import httpx
from bs4 import BeautifulSoup
from sqlalchemy.orm import Session

from .models import User, Job, CVProfile, AppSettings, AgentLog
from .notifier import send_telegram_message, send_email_alert, send_whatsapp_digest
from .llm_service import call_llm
from .ai_web_search import fetch_source_3_ai_web_search
from .llm_web_search import fetch_source_4_llm_web_search
from .jobspy_service import fetch_jobspy_public


def log_agent_event(
    db: Session,
    user_id: int,
    level: str,
    message: str,
    run_id: Optional[str] = None,
    source_tag: Optional[str] = None,
):
    entry = AgentLog(
        user_id=user_id,
        level=level,
        message=message,
        run_id=run_id,
        source_tag=source_tag,
    )
    db.add(entry)
    db.commit()


def clean_description_text(raw_html_or_text: str, max_len: int = 8000) -> str:
    if not raw_html_or_text:
        return ""
    soup = BeautifulSoup(raw_html_or_text, "html.parser")
    for br in soup.find_all(["br", "p", "div", "li", "h1", "h2", "h3", "h4"]):
        if br.name == "li":
            br.insert_before("\n• ")
        else:
            br.insert_after("\n")
    text = soup.get_text()
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.splitlines()]
    cleaned = "\n".join(line for line in lines if line)
    return cleaned[:max_len]


def classify_job(title: str, description: str) -> Dict[str, Any]:
    text = f"{title} {description}".lower()

    if any(k in text for k in ["intern", "internship"]):
        job_type = "Internship"
    elif any(k in text for k in ["trainee", "mto", "management trainee", "graduate program"]):
        job_type = "Trainee"
    else:
        job_type = "Full-time"

    if "unpaid" in text or "no stipend" in text:
        stipend_status = "Unpaid"
    elif any(k in text for k in ["paid", "stipend", "salary", "pkr", "usd", "$"]):
        stipend_status = "Paid"
    else:
        stipend_status = "Not Specified"

    if "remote" in text:
        work_mode = "Remote"
    elif "hybrid" in text:
        work_mode = "Hybrid"
    else:
        work_mode = "On-site"

    is_fresher = (
        job_type in ["Internship", "Trainee"]
        or any(k in text for k in ["fresher", "fresh graduate", "entry level", "entry-level", "junior", "0-1 year", "no experience"])
    )

    return {
        "job_type": job_type,
        "stipend_status": stipend_status,
        "work_mode": work_mode,
        "is_fresher_friendly": is_fresher,
    }


def is_karachi_location(location: str, title: str = "", description: str = "") -> bool:
    loc_lower = (location or "").lower()
    combined = f"{location} {title} {(description or '')[:500]}".lower()
    return (
        "karachi" in combined
        or "sindh" in loc_lower
        or "pakistan" in combined
        or "remote" in loc_lower
        or bool(re.search(r"\bpk\b", loc_lower))
    )


def is_it_related_job(title: str, description: str) -> bool:
    text = f"{title} {description}".lower()
    it_keywords = [
        "software", "developer", "engineer", "programmer", "sqa", "quality assurance",
        "testing", "test engineer", "tester", "playwright", "selenium", "cypress", "postman",
        "frontend", "front-end", "backend", "back-end", "full stack", "fullstack", "web",
        "mobile", "android", "ios", "react", "node", "python", "java", "javascript",
        "typescript", "php", "laravel", "flutter", "kotlin", "swift", "c#", ".net", "c++",
        "sql", "database", "devops", "docker", "aws", "azure", "cloud", "cyber", "security",
        "data", "machine learning", "information technology", "computer science",
        "tech", "technology", "systems", "network", "automation", "analyst", "analytics",
        "wordpress", "shopify", "helpdesk", "support", "erp", "sap", "ui/ux", "ui ux",
        "digital", "coding", "coder", "computing", "fresher", "trainee",
    ]
    if any(k in text for k in it_keywords):
        return True
    return bool(re.search(r"\b(it|qa|cs|ai|ml|ui|ux|api|se|bsit|bsse|bscs)\b", text))


def compute_match_score(job_title: str, job_desc: str, cvs: List[CVProfile]) -> Dict[str, Any]:
    if not cvs:
        return {
            "score": 45,
            "best_cv_name": "Default Profile",
            "reason": "Upload a CV for personalized skill matching.",
            "missing_skills": "",
        }

    combined_job = f"{job_title} {job_desc}".lower()
    best_score = 0
    best_cv = cvs[0].name
    best_reason = ""
    best_missing = ""

    common_tech_vocab = [
        "python", "javascript", "typescript", "react", "node.js", "sql", "postgresql",
        "mysql", "mongodb", "docker", "aws", "git", "playwright", "selenium", "cypress",
        "postman", "api testing", "automation testing", "manual testing", "jira",
        "ci/cd", "linux", "java", "c#", "c++", "fastapi", "django", "rest api",
    ]

    for cv in cvs:
        skills = [s.strip().lower() for s in (cv.extracted_skills or "").split(",") if s.strip()]
        role_words = [w.lower() for w in (cv.target_role or "").split() if len(w) > 2]

        matched_skills = [s for s in skills if s in combined_job]
        matched_role = [w for w in role_words if w in job_title.lower()]
        missing_in_cv = [
            t.title() for t in common_tech_vocab
            if t in combined_job and not any(t in s for s in skills)
        ][:5]

        skill_score = min(65, len(matched_skills) * 12)
        role_score = min(35, len(matched_role) * 15)
        total = min(98, max(20, skill_score + role_score))

        if total >= best_score:
            best_score = total
            best_cv = cv.name
            best_missing = ", ".join(missing_in_cv)
            if matched_skills:
                best_reason = f"Matched skills: {', '.join(matched_skills[:6])}"
            elif matched_role:
                best_reason = f"Aligned with target role: {cv.target_role}"
            else:
                best_reason = "General domain alignment"

    return {
        "score": best_score,
        "best_cv_name": best_cv,
        "reason": best_reason,
        "missing_skills": best_missing,
    }


def _extract_json_block(raw_text: str) -> dict:
    cleaned = (raw_text or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except Exception:
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if match:
            return json.loads(match.group(0))
        raise ValueError("Could not parse JSON from AI response.")


async def compute_ai_batch_matches(
    cfg: AppSettings,
    cvs: List[CVProfile],
    jobs_to_score: List[Dict[str, Any]],
) -> Dict[int, Dict[str, Any]]:
    if not cfg.ai_enabled or not cvs or not jobs_to_score:
        return {}

    cv_profiles_block = []
    for idx, cv in enumerate(cvs, start=1):
        cv_profiles_block.append(
            f"CV #{idx} Name: {cv.name}\n"
            f"Target Role: {cv.target_role}\n"
            f"Experience Level: {cv.experience_level or 'Fresher / Entry-Level'}\n"
            f"Skills: {cv.extracted_skills or 'General'}\n"
            f"Summary: {(cv.ai_summary or cv.raw_text[:600])[:600]}"
        )
    cvs_text = "\n---\n".join(cv_profiles_block)

    results_map: Dict[int, Dict[str, Any]] = {}
    batch_size = 8

    for start_idx in range(0, len(jobs_to_score), batch_size):
        chunk = jobs_to_score[start_idx : start_idx + batch_size]
        jobs_block = []
        for local_i, j in enumerate(chunk):
            global_i = start_idx + local_i
            jobs_block.append(
                f"Job ID {global_i}:\n"
                f"Title: {j['title']}\n"
                f"Company: {j['company']} ({j.get('location', 'Remote')})\n"
                f"Type: {j['job_type']} | Fresher Friendly: {j['is_fresher_friendly']}\n"
                f"Description Excerpt: {(j.get('description') or '')[:900]}"
            )

        prompt = (
            "Evaluate each job below against the candidate's CV profiles.\n"
            "Return STRICT JSON with key `matches` containing a list of objects, one per Job ID:\n"
            '{\n'
            '  "matches": [\n'
            '    {\n'
            '      "job_id": 0,\n'
            '      "match_score": 82,\n'
            '      "best_cv_name": "Exact CV Name",\n'
            '      "match_reason": "1 concise sentence explaining why this CV fits or lacks seniority",\n'
            '      "missing_skills": "Comma-separated list of 2-5 specific technical skills/tools requested in the job that are missing from the CV (or empty string if none)"\n'
            '    }\n'
            '  ]\n'
            '}\n\n'
            "Scoring rules:\n"
            "- Penalize senior/5+ year roles heavily (score 15-35) if candidate is Fresher/Entry-Level.\n"
            "- Reward internships, trainee, junior, and strong skill overlap (score 65-96).\n\n"
            f"CANDIDATE CVS:\n{cvs_text}\n\n"
            f"JOBS TO EVALUATE:\n" + "\n===\n".join(jobs_block)
        )

        try:
            raw_reply = await call_llm(
                provider=cfg.ai_provider,
                api_key=cfg.ai_api_key,
                model=cfg.ai_model,
                prompt=prompt,
                system_instruction="You are an expert technical recruiter and ATS semantic matching engine. Output valid JSON only.",
                json_mode=True,
            )
            parsed = _extract_json_block(raw_reply)
            valid_cv_names = {c.name for c in cvs}
            default_cv_name = cvs[0].name

            for item in parsed.get("matches", []):
                jid = int(item.get("job_id", -1))
                if jid < 0 or jid >= len(jobs_to_score):
                    continue
                score_val = float(item.get("match_score", 50))
                score_val = max(5.0, min(99.0, round(score_val, 1)))
                chosen_cv = str(item.get("best_cv_name") or default_cv_name).strip()
                if chosen_cv not in valid_cv_names:
                    chosen_cv = default_cv_name

                missing_raw = item.get("missing_skills", "")
                if isinstance(missing_raw, list):
                    missing_str = ", ".join(str(x).strip() for x in missing_raw if str(x).strip())
                else:
                    missing_str = str(missing_raw or "").strip()

                results_map[jid] = {
                    "score": score_val,
                    "best_cv_name": chosen_cv,
                    "reason": str(item.get("match_reason") or "AI semantic match evaluated.").strip(),
                    "missing_skills": missing_str[:400],
                }
        except Exception as e:
            print(f"[STAGE 3 AI BATCH MATCH FALLBACK] {e}")
            continue

    return results_map


def make_source_job_id(source: str, raw_id: Any, apply_url: str, title: str, company: str) -> str:
    if raw_id is not None and str(raw_id).strip():
        return str(raw_id).strip()[:250]
    seed = f"{source}|{apply_url}|{title}|{company}".encode("utf-8", errors="ignore")
    return hashlib.md5(seed).hexdigest()


def normalize_job_url(url: str) -> str:
    """Layer-1 dedup key: scheme + lowercase host + clean path (no query params or trailing slash)."""
    raw = str(url or "").strip()
    if not raw:
        return ""
    try:
        parsed = urlparse(raw)
        if parsed.scheme and parsed.netloc:
            clean_path = re.sub(r"/{2,}", "/", parsed.path or "").rstrip("/")
            return f"{parsed.scheme.lower()}://{parsed.netloc.lower()}{clean_path}"
    except Exception:
        pass
    return raw.split("?", 1)[0].split("#", 1)[0].rstrip("/").lower()


def normalize_job_fingerprint(title: str, company: str) -> str:
    """Layer-2 dedup key: lowercase(title)|lowercase(company) stripped of extra spaces/punctuation."""
    t = re.sub(r"[^a-z0-9]+", " ", str(title or "").lower()).strip()
    c = re.sub(r"[^a-z0-9]+", " ", str(company or "").lower()).strip()
    if not t:
        return ""
    return f"{t}|{c}"


def build_digest_email_html(jobs: List[Job]) -> str:
    cards_html = []
    for j in jobs[:15]:
        score = int(round(j.match_score or 0))
        if score >= 75:
            score_bg = "#dcfce7"
            score_color = "#166534"
        elif score >= 50:
            score_bg = "#e0e7ff"
            score_color = "#3730a3"
        else:
            score_bg = "#fef3c7"
            score_color = "#92400e"

        fresher_badge = ""
        if j.is_fresher_friendly:
            fresher_badge = (
                '<span style="display:inline-block;background:#ecfdf5;color:#047857;'
                'border:1px solid #a7f3d0;font-size:11px;font-weight:700;padding:3px 9px;'
                'border-radius:999px;margin-right:6px;margin-bottom:4px;">Fresher Friendly</span>'
            )

        reason_block = ""
        if j.match_reason:
            reason_block = (
                f'<div style="font-size:12px;color:#475569;background:#f8fafc;border-left:3px solid #6366f1;'
                f'padding:7px 10px;border-radius:6px;margin:10px 0 8px 0;">'
                f'<strong>AI Match Insight ({j.best_cv_name or "Profile"}):</strong> {j.match_reason}'
                f'</div>'
            )

        missing_block = ""
        if j.missing_skills:
            missing_block = (
                f'<div style="font-size:12px;color:#9a3412;background:#fff7ed;border-left:3px solid #f97316;'
                f'padding:6px 10px;border-radius:6px;margin:0 0 12px 0;">'
                f'<strong>Skills Gap to Bridge:</strong> {j.missing_skills}'
                f'</div>'
            )

        card = f"""
        <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;padding:18px 20px;margin-bottom:14px;box-shadow:0 2px 6px rgba(15,23,42,0.04);">
            <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                    <td valign="top" style="padding-right:10px;">
                        <div style="font-size:17px;font-weight:800;color:#0f172a;line-height:1.35;margin-bottom:4px;">
                            {j.title}
                        </div>
                        <div style="font-size:14px;font-weight:700;color:#4f46e5;margin-bottom:6px;">
                            {j.company} <span style="color:#94a3b8;font-weight:400;">•</span> <span style="color:#475569;font-weight:600;">{j.location or "Remote"}</span>
                        </div>
                    </td>
                    <td valign="top" align="right" style="white-space:nowrap;">
                        <span style="display:inline-block;background:{score_bg};color:{score_color};font-size:12px;font-weight:800;padding:5px 11px;border-radius:999px;">
                            {score}% Match
                        </span>
                    </td>
                </tr>
            </table>

            <div style="margin-top:8px;margin-bottom:10px;">
                <span style="display:inline-block;background:#f1f5f9;color:#334155;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;margin-right:6px;margin-bottom:4px;">
                    {j.job_type}
                </span>
                <span style="display:inline-block;background:#f1f5f9;color:#334155;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;margin-right:6px;margin-bottom:4px;">
                    {j.work_mode}
                </span>
                <span style="display:inline-block;background:#eef2ff;color:#4338ca;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;margin-right:6px;margin-bottom:4px;text-transform:uppercase;">
                    {(j.source or "WEB").upper()}
                </span>
                {fresher_badge}
            </div>

            {reason_block}
            {missing_block}

            <div style="margin-top:12px;">
                <a href="{j.apply_url}" target="_blank" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-size:13px;font-weight:800;padding:10px 18px;border-radius:9px;letter-spacing:0.2px;">
                    Apply Now &rarr;
                </a>
            </div>
        </div>
        """
        cards_html.append(card)

    extra_note = ""
    if len(jobs) > 15:
        extra_note = (
            f'<p style="text-align:center;font-size:13px;color:#64748b;margin-top:10px;">'
            f'+ {len(jobs) - 15} more matched jobs are waiting in your <strong>JobHunter AI Dashboard</strong>.'
            f'</p>'
        )

    return f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;padding:24px 12px;">
            <tr>
                <td align="center">
                    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;">
                        <tr>
                            <td style="background:linear-gradient(135deg,#0f172a 0%,#312e81 55%,#4f46e5 100%);background-color:#1e1b4b;border-radius:16px;padding:26px 24px;color:#ffffff;">
                                <div style="font-size:11px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:#a5b4fc;margin-bottom:6px;">
                                    JOBHUNTER AI &bull; AUTONOMOUS CAREER AGENT
                                </div>
                                <div style="font-size:24px;font-weight:900;color:#ffffff;line-height:1.25;margin-bottom:6px;">
                                    {len(jobs)} New Matched Opportunities
                                </div>
                                <div style="font-size:13px;color:#e0e7ff;line-height:1.5;">
                                    Freshly discovered and ranked against your active CV skills &amp; target roles.
                                </div>
                            </td>
                        </tr>
                        <tr><td style="height:18px;"></td></tr>
                        <tr>
                            <td>
                                {"".join(cards_html)}
                                {extra_note}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:18px 12px 6px 12px;text-align:center;font-size:12px;color:#64748b;">
                                Sent automatically by <strong>JobHunter AI</strong> &bull; {datetime.utcnow().strftime("%d %b %Y, %H:%M UTC")}
                            </td>
                        </tr>
                    </table>
                </td>
            </tr>
        </table>
    </body>
    </html>
    """


def build_smart_search_terms(cfg: AppSettings, cvs: List[CVProfile]) -> tuple[str, str]:
    manual_li = [k.strip() for k in (cfg.linkedin_keywords or "").split(",") if k.strip()]
    manual_js = [q.strip() for q in (cfg.jsearch_queries or "").split(",") if q.strip()]

    if not cfg.ai_enabled or not cvs:
        return ", ".join(manual_li), ", ".join(manual_js)

    ai_queries: List[str] = []
    for cv in cvs:
        for q in (cv.ai_search_queries or "").split(","):
            q_clean = q.strip()
            if q_clean and q_clean.lower() not in [x.lower() for x in ai_queries]:
                ai_queries.append(q_clean)

    if not ai_queries:
        return ", ".join(manual_li), ", ".join(manual_js)

    combined_li = list(dict.fromkeys(ai_queries[:3] + manual_li))[:5]
    combined_js = list(dict.fromkeys([f"{q} Pakistan" for q in ai_queries[:2]] + manual_js))[:4]
    return ", ".join(combined_li), ", ".join(combined_js)


async def fetch_source_1_global() -> List[Dict[str, Any]]:
    results = []
    async with httpx.AsyncClient(timeout=20) as client:
        try:
            r = await client.get("https://remotive.com/api/remote-jobs?category=software-dev&limit=20")
            if r.status_code == 200:
                for item in r.json().get("jobs", [])[:15]:
                    url = item.get("url", "")
                    title = item.get("title", "")
                    company = item.get("company_name", "Unknown")
                    results.append({
                        "source_job_id": make_source_job_id("remotive", item.get("id"), url, title, company),
                        "title": title,
                        "company": company,
                        "location": item.get("candidate_required_location", "Remote"),
                        "source": "remotive",
                        "apply_url": url,
                        "description": clean_description_text(item.get("description", "")),
                    })
        except Exception as e:
            print(f"[REMOTIVE ERROR] {e}")

        try:
            r2 = await client.get("https://www.arbeitnow.com/api/job-board-api")
            if r2.status_code == 200:
                for item in r2.json().get("data", [])[:15]:
                    url = item.get("url", "")
                    title = item.get("title", "")
                    company = item.get("company_name", "Unknown")
                    results.append({
                        "source_job_id": make_source_job_id("arbeitnow", item.get("slug"), url, title, company),
                        "title": title,
                        "company": company,
                        "location": item.get("location", "Remote"),
                        "source": "arbeitnow",
                        "apply_url": url,
                        "description": clean_description_text(item.get("description", "")),
                    })
        except Exception as e:
            print(f"[ARBEITNOW ERROR] {e}")

    return results


async def fetch_linkedin_job_detail(client: httpx.AsyncClient, apply_url: str, fallback_text: str) -> str:
    try:
        m = re.search(r"-(\d+)(?:/)?$", apply_url) or re.search(r"/view/(\d+)", apply_url)
        if not m:
            return fallback_text
        job_id = m.group(1)
        detail_url = f"https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/{job_id}"
        resp = await client.get(detail_url, timeout=10)
        if resp.status_code == 200:
            soup = BeautifulSoup(resp.text, "html.parser")
            desc_box = soup.select_one("div.show-more-less-html__markup") or soup.select_one("div.description__text")
            if desc_box:
                cleaned = clean_description_text(str(desc_box))
                if cleaned:
                    return cleaned
    except Exception:
        pass
    return fallback_text


async def fetch_source_2_linkedin(keywords: List[str], location: str = "Pakistan") -> List[Dict[str, Any]]:
    if not keywords:
        return []
    results: List[Dict[str, Any]] = []
    seen_urls = set()
    clean_keywords = [str(k).strip() for k in keywords if str(k).strip()][:5]
    primary_loc = (location or "Pakistan").strip()
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        ),
        "Accept-Language": "en-US,en;q=0.9",
    }
    search_url = "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search"
    target_cap = 25

    async def _fetch_for_location(client: httpx.AsyncClient, loc_str: str) -> int:
        added_here = 0
        for kw in clean_keywords:
            if len(results) >= target_cap:
                break
            for start_offset in (0, 25):
                if len(results) >= target_cap:
                    break
                try:
                    if start_offset > 0 or added_here > 0:
                        await asyncio.sleep(0.5)
                    params = {"keywords": kw, "location": loc_str, "start": start_offset}
                    resp = await client.get(search_url, params=params)
                    if resp.status_code != 200:
                        break
                    soup = BeautifulSoup(resp.text, "html.parser")
                    cards = soup.select("li")
                    if not cards:
                        break
                    page_found = 0
                    for card in cards[:12]:
                        if len(results) >= target_cap:
                            break
                        title_el = card.select_one("h3.base-search-card__title")
                        comp_el = card.select_one("h4.base-search-card__subtitle")
                        loc_el = card.select_one("span.job-search-card__location")
                        link_el = card.select_one("a.base-card__full-link")
                        if not (title_el and link_el):
                            continue
                        apply_url = link_el.get("href", "").split("?")[0].strip()
                        norm_u = normalize_job_url(apply_url)
                        if not apply_url or (norm_u and norm_u in seen_urls):
                            continue
                        if norm_u:
                            seen_urls.add(norm_u)
                        title = title_el.get_text(strip=True)
                        company = comp_el.get_text(strip=True) if comp_el else "LinkedIn Employer"
                        job_location = loc_el.get_text(strip=True) if loc_el else loc_str
                        fallback_desc = f"{title} at {company} ({job_location}). Open the Apply link for full LinkedIn posting details."
                        full_desc = await fetch_linkedin_job_detail(client, apply_url, fallback_desc)
                        results.append({
                            "source_job_id": make_source_job_id("linkedin", None, apply_url, title, company),
                            "title": title,
                            "company": company,
                            "location": job_location,
                            "source": "linkedin",
                            "apply_url": apply_url,
                            "description": full_desc,
                        })
                        page_found += 1
                        added_here += 1
                    if page_found == 0:
                        break
                except Exception as e:
                    print(f"[LINKEDIN PUBLIC ERROR] ({kw} / {loc_str} / start={start_offset}) {e}")
                    break
        return added_here

    async with httpx.AsyncClient(timeout=20, headers=headers) as client:
        await _fetch_for_location(client, primary_loc)
        # Broader location fallback (e.g., Karachi -> Pakistan) if fewer than 5 jobs found
        if len(results) < 5 and primary_loc.lower() not in ("pakistan", "worldwide"):
            await asyncio.sleep(0.5)
            await _fetch_for_location(client, "Pakistan")

    return results


def _build_jsearch_queries_from_filters(cfg: AppSettings, cvs: List[CVProfile]) -> tuple[List[str], str, bool]:
    """Derive Source 3 JSearch queries strictly from bottom IT/Non-IT category, city, and CV filters."""
    def _parse_list(raw_val, fallback):
        if isinstance(raw_val, list):
            return raw_val
        if isinstance(raw_val, str) and raw_val.strip():
            try:
                parsed = json.loads(raw_val)
                if isinstance(parsed, list):
                    return parsed
            except Exception:
                pass
        return list(fallback)

    block = (
        cfg.active_filter_block
        if getattr(cfg, "active_filter_block", "it") in ("it", "non_it")
        else "it"
    )
    it_opts = [str(x).strip() for x in _parse_list(getattr(cfg, "it_selected_options", None), ["it_all_jobs"]) if str(x).strip()]
    non_it_lvls = [str(x).strip() for x in _parse_list(getattr(cfg, "non_it_role_levels", None), ["regular", "freshers_internships"]) if str(x).strip()]
    is_global_remote = block == "it" and "it_global_remote" in it_opts

    if is_global_remote:
        loc = "Worldwide Remote"
    else:
        city_raw = (
            (getattr(cfg, "it_city", None) or "Overall Pakistan")
            if block == "it"
            else (getattr(cfg, "non_it_city", None) or "Overall Pakistan")
        ).strip()
        loc = "Pakistan" if not city_raw or city_raw == "Overall Pakistan" else city_raw

    cv_terms: List[str] = []
    seen_cv = set()
    for cv in cvs:
        for raw_q in (cv.ai_search_queries or "").split(","):
            q_clean = raw_q.strip()
            if q_clean and q_clean.lower() not in seen_cv:
                seen_cv.add(q_clean.lower())
                cv_terms.append(q_clean)
        role_clean = (cv.target_role or "").strip()
        if role_clean and role_clean.lower() not in seen_cv:
            seen_cv.add(role_clean.lower())
            cv_terms.append(role_clean)

    base_terms: List[str] = []
    if block == "it":
        interns_only = "it_internships_freshers" in it_opts and not is_global_remote and "it_all_jobs" not in it_opts
        for term in cv_terms:
            lower_t = term.lower()
            if interns_only and not any(k in lower_t for k in ("intern", "fresher", "trainee", "junior", "entry")):
                base_terms.append(f"{term} intern")
            else:
                base_terms.append(term)
        if is_global_remote:
            base_terms.extend(["software engineer", "IT developer"])
        elif "it_internships_freshers" in it_opts:
            base_terms.extend(["software intern", "IT fresher"])
        else:
            base_terms.extend(["software engineer", "IT developer"])
    else:
        non_it_selected = (getattr(cfg, "non_it_selected_field", "") or "").strip()
        non_it_custom = (getattr(cfg, "non_it_custom_field", "") or "").strip()
        field = non_it_custom if non_it_selected == "Other" else ((getattr(cfg, "non_it_effective_field", "") or "").strip() or non_it_selected)
        if field.lower() == "other":
            field = ""
        if field:
            if "freshers_internships" in non_it_lvls:
                base_terms.extend([f"{field} intern", f"{field} trainee"])
            if "regular" in non_it_lvls:
                base_terms.append(field)
        base_terms.extend(cv_terms)

    final_queries: List[str] = []
    seen_q = set()
    for term in base_terms:
        t_clean = re.sub(r"\s+", " ", term).strip()
        if not t_clean:
            continue
        if is_global_remote:
            q_built = t_clean if "remote" in t_clean.lower() else f"{t_clean} remote"
        else:
            q_built = t_clean if loc.lower() in t_clean.lower() else f"{t_clean} {loc}"
        key = q_built.lower()
        if key not in seen_q:
            seen_q.add(key)
            final_queries.append(q_built)
    return final_queries[:3], loc, is_global_remote


def _parse_utc_datetime(ts_val: Any = None, iso_val: Any = None) -> Optional[datetime]:
    """Parse a Unix timestamp (seconds or ms) or ISO-8601 UTC string into a timezone-aware UTC datetime."""
    if ts_val is not None and str(ts_val).strip() != "":
        try:
            num = float(ts_val)
            if num > 1e12:
                num = num / 1000.0
            if num > 0:
                return datetime.fromtimestamp(num, tz=timezone.utc)
        except Exception:
            pass
    if iso_val is not None and str(iso_val).strip():
        raw = str(iso_val).strip()
        try:
            if raw.endswith("Z"):
                raw = raw[:-1] + "+00:00"
            dt = datetime.fromisoformat(raw)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)
        except Exception:
            pass
    return None


def _format_utc_iso(dt: Optional[datetime]) -> Optional[str]:
    if not dt:
        return None
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


JSEARCH_QUOTA_EXCEEDED_MSG = (
    "Your JSearch RapidAPI limit is over. Use another API key, upgrade your subscription "
    "to increase your limit, or wait for your next reset (resets after a month)."
)


def _is_rapidapi_quota_exhausted(status_code: int, headers: Any, detail: str) -> bool:
    rem_raw = headers.get("x-ratelimit-requests-remaining") if headers is not None else None
    if rem_raw is not None:
        try:
            if int(str(rem_raw).strip()) <= 0:
                return True
        except Exception:
            pass
    if status_code == 429:
        return True
    low = (detail or "").lower()
    if any(k in low for k in ("quota", "rate limit", "too many requests", "exceeded the monthly", "limit exceeded")):
        return True
    return False


def _normalize_jsearch_field_phrase(raw_text: str) -> str:
    """Split long slash/ampersand field names and keep a short core phrase for JSearch."""
    parts = [re.sub(r"\s+", " ", p).strip(" -|,") for p in re.split(r"[/&]+", str(raw_text or ""))]
    parts = [p for p in parts if p]
    if not parts:
        return ""
    words = parts[0].split()
    return " ".join(words[:3]).strip()


def _prepare_jsearch_queries(
    raw_queries: List[str],
    loc: str,
    is_global_remote: bool,
) -> tuple[List[str], str]:
    """
    Normalize JSearch-only queries so long slash/ampersand field names
    (e.g. 'MBBS / General Medicine & Clinical Practice intern Karachi') become concise
    ('MBBS intern Karachi'), and return a short core term for the single Pakistan fallback.
    """
    cleaned_queries: List[str] = []
    seen = set()
    short_core_term = ""
    loc_clean = (loc or "Pakistan").strip()

    for raw_q in (raw_queries or []):
        q = re.sub(r"\s+", " ", str(raw_q or "")).strip()
        if not q:
            continue
        # Strip trailing location/remote token before normalizing the field portion
        base = q
        if not is_global_remote and loc_clean:
            base = re.sub(rf"\s+{re.escape(loc_clean)}$", "", base, flags=re.IGNORECASE).strip()
        elif is_global_remote:
            base = re.sub(r"\s+remote$", "", base, flags=re.IGNORECASE).strip()

        stage_suffix = ""
        stage_match = re.search(r"\b(intern|trainee|fresher)\b", base, flags=re.IGNORECASE)
        if stage_match:
            stage_suffix = stage_match.group(1).lower()
            base_no_stage = re.sub(r"\b(intern|trainee|fresher)\b", "", base, flags=re.IGNORECASE).strip()
        else:
            base_no_stage = base

        if "/" in base_no_stage or "&" in base_no_stage:
            core = _normalize_jsearch_field_phrase(base_no_stage)
        else:
            core = re.sub(r"\s+", " ", base_no_stage).strip()

        if not core:
            core = _normalize_jsearch_field_phrase(base)
        if core and not short_core_term:
            short_core_term = core

        rebuilt_core = f"{core} {stage_suffix}".strip() if (stage_suffix and stage_suffix not in core.lower()) else core
        if is_global_remote:
            final_q = rebuilt_core if "remote" in rebuilt_core.lower() else f"{rebuilt_core} remote"
        else:
            final_q = rebuilt_core if loc_clean.lower() in rebuilt_core.lower() else f"{rebuilt_core} {loc_clean}"
        final_q = re.sub(r"\s+", " ", final_q).strip()
        if final_q and final_q.lower() not in seen:
            seen.add(final_q.lower())
            cleaned_queries.append(final_q)

    return cleaned_queries[:3], short_core_term


async def fetch_source_3_jsearch(
    api_key: str,
    queries: List[str],
    db: Optional[Session] = None,
    user_id: Optional[int] = None,
    run_id: Optional[str] = None,
    max_results: int = 25,
    is_global_remote: bool = False,
    quota_state: Optional[Dict[str, Any]] = None,
    fallback_core_term: str = "",
) -> List[Dict[str, Any]]:
    if not api_key or not api_key.strip() or not queries:
        return []
    results = []
    s1_tag = "[Source 1: JSearch Live Aggregator (LinkedIn, Indeed & Glassdoor)]"
    limit_n = max(12, int(max_results or 25))
    headers = {
        "X-RapidAPI-Key": api_key.strip(),
        "X-RapidAPI-Host": "jsearch.p.rapidapi.com",
    }
    executed_queries_lower = set()
    quota_exceeded_hit = False

    async def _execute_single_jsearch_query(client: httpx.AsyncClient, query_str: str, is_fallback: bool = False) -> int:
        nonlocal quota_exceeded_hit
        executed_queries_lower.add(query_str.lower())
        params = {"query": query_str, "page": "1", "num_pages": "1", "date_posted": "all"}
        if is_global_remote:
            params["work_from_home"] = "true"
        else:
            params["country"] = "pk"
        try:
            resp = await client.get(
                "https://jsearch.p.rapidapi.com/search-v2",
                params=params,
            )
            data_items = []
            api_err = ""
            try:
                body = resp.json()
                if isinstance(body, dict):
                    raw_data = body.get("data")
                    if isinstance(raw_data, dict):
                        data_items = raw_data.get("jobs") or []
                    elif isinstance(raw_data, list):
                        data_items = raw_data
                    if resp.status_code != 200 or body.get("error") or body.get("message"):
                        api_err = str(body.get("message") or body.get("error") or "")[:200]
            except Exception:
                if resp.status_code != 200:
                    api_err = (resp.text or "")[:200]

            err_part = f" | error='{api_err}'" if api_err else ""
            quota_over = _is_rapidapi_quota_exhausted(resp.status_code, resp.headers, api_err)
            if quota_over:
                quota_exceeded_hit = True
                if quota_state is not None:
                    quota_state["exceeded"] = True
                    quota_state["message"] = JSEARCH_QUOTA_EXCEEDED_MSG
                if db is not None and user_id is not None:
                    log_agent_event(
                        db,
                        user_id,
                        "WARNING",
                        f"{s1_tag} {JSEARCH_QUOTA_EXCEEDED_MSG}",
                        run_id=run_id,
                        source_tag="source_1",
                    )
                if resp.status_code != 200:
                    return 0

            fb_prefix = "[FALLBACK-PK] " if is_fallback else ""
            diag_msg = (
                f"[DIAG S1-JSEARCH] {fb_prefix}params={params} | "
                f"status={resp.status_code} | data_len={len(data_items)}{err_part}"
            )
            print(diag_msg)
            if db is not None and user_id is not None and not quota_over:
                log_agent_event(
                    db,
                    user_id,
                    "ERROR" if resp.status_code != 200 else "INFO",
                    f"{s1_tag} {diag_msg}",
                    run_id=run_id,
                    source_tag="source_1",
                )

            if resp.status_code == 200:
                for item in data_items[:limit_n]:
                    title = item.get("job_title", "")
                    company = item.get("employer_name", "Company")
                    apply_url = item.get("job_apply_link") or item.get("job_google_link") or ""
                    loc_val = (
                        (item.get("job_location") or "").strip()
                        or f"{item.get('job_city') or ''} {item.get('job_country') or ''}".strip()
                        or "Remote"
                    )
                    posted_dt = _parse_utc_datetime(
                        item.get("job_posted_at_timestamp"),
                        item.get("job_posted_at_datetime_utc"),
                    )
                    posted_str = _format_utc_iso(posted_dt) or (item.get("job_posted_at") or None)
                    exp_ts = item.get("job_offer_expiration_timestamp")
                    exp_iso = item.get("job_offer_expiration_datetime_utc")
                    exp_dt = _parse_utc_datetime(exp_ts, exp_iso)
                    deadline_str = _format_utc_iso(exp_dt)
                    results.append({
                        "source_job_id": make_source_job_id("jsearch", item.get("job_id"), apply_url, title, company),
                        "title": title,
                        "company": company,
                        "location": loc_val,
                        "source": "jsearch",
                        "apply_url": apply_url,
                        "description": clean_description_text(item.get("job_description") or ""),
                        "posted_at": posted_str,
                        "deadline": deadline_str,
                        "expiration_timestamp": exp_ts,
                        "expiration_datetime_utc": exp_iso,
                    })
                return len(data_items)
            return 0
        except Exception as e:
            err_msg = f"{type(e).__name__}: {e}"
            diag_msg = f"[DIAG S1-JSEARCH] params={params} | status=EXCEPTION | data_len=0 | error='{err_msg}'"
            print(diag_msg)
            if db is not None and user_id is not None:
                log_agent_event(
                    db,
                    user_id,
                    "ERROR",
                    f"{s1_tag} {diag_msg}",
                    run_id=run_id,
                    source_tag="source_1",
                )
            return 0

    async with httpx.AsyncClient(timeout=20, headers=headers) as client:
        for query in queries[:3]:
            if quota_exceeded_hit:
                break
            await _execute_single_jsearch_query(client, query, is_fallback=False)

        # Single Pakistan-wide fallback if all initial city-level queries returned 0 jobs
        if not results and not is_global_remote and not quota_exceeded_hit:
            core = (fallback_core_term or _normalize_jsearch_field_phrase(queries[0])).strip()
            if core:
                fb_query = core if "pakistan" in core.lower() else f"{core} Pakistan"
                if fb_query.lower() not in executed_queries_lower:
                    await _execute_single_jsearch_query(client, fb_query, is_fallback=True)
    return results


async def run_agent_for_user(db: Session, user_id: int, force_refresh: bool = False) -> Dict[str, Any]:
    cfg = db.query(AppSettings).filter(AppSettings.user_id == user_id).first()
    if not cfg:
        return {"collected": {"total_added": 0}, "notified_count": 0}

    cvs = db.query(CVProfile).filter(CVProfile.user_id == user_id).all()
    raw_jobs: List[Dict[str, Any]] = []

    selected_sources: List[str] = []
    if bool(cfg.enable_jsearch):
        selected_sources.append("Source 1: JSearch Live Aggregator (RapidAPI)")
    if bool(getattr(cfg, "enable_ai_web_search", False)):
        selected_sources.append("Source 2: Search API + Groq (Tavily / Serper)")
    if bool(getattr(cfg, "enable_llm_web_search", False)):
        selected_sources.append("Source 3: Web Search + LLM (Groq)")
    if bool(cfg.enable_linkedin_public):
        selected_sources.append("Source 4: LinkedIn Public Jobs (Pakistan & Local)")
    if bool(getattr(cfg, "enable_jobspy_public", False)):
        selected_sources.append("Source 5: JobSpy Public (Indeed & Glassdoor)")
    if bool(getattr(cfg, "enable_global_apis", False)):
        selected_sources.append("Source 6: Global Remote API")

    if not selected_sources:
        log_agent_event(
            db,
            user_id,
            "WARNING",
            "Scan skipped: no active job sources are selected. Enable at least one job source.",
        )
        return {"collected": {"total_fetched": 0, "total_added": 0}, "notified_count": 0}

    selected_sources_summary = ", ".join(selected_sources)
    run_id = f"scan_{int(datetime.utcnow().timestamp())}_{uuid.uuid4().hex[:6]}"
    log_agent_event(
        db,
        user_id,
        "INFO",
        f"Scan started (parallel) — Selected sources ran: {selected_sources_summary}",
        run_id=run_id,
        source_tag="scan",
    )

    jsearch_quota_state: Dict[str, Any] = {"exceeded": False, "message": ""}
    ai_web_search_status: Dict[str, Any] = {"status": "disabled", "reason": ""}
    llm_web_search_status: Dict[str, Any] = {"status": "disabled", "reason": ""}
    jobspy_public_status: Dict[str, Any] = {"status": "disabled", "reason": ""}
    shared_queries, shared_loc, shared_is_global_remote = _build_jsearch_queries_from_filters(cfg, cvs)
    max_per_source = max(25, int(getattr(cfg, "results_per_source", 25) or 25))

    async def _run_source_1_jsearch() -> List[Dict[str, Any]]:
        if not bool(cfg.enable_jsearch):
            return []
        s1_tag = "[Source 1: JSearch Live Aggregator (LinkedIn, Indeed & Glassdoor)]"
        if not (cfg.jsearch_api_key or "").strip():
            log_agent_event(
                db, user_id, "WARNING",
                f"{s1_tag} Skipped — no RapidAPI key configured.",
                run_id=run_id, source_tag="source_1",
            )
            return []
        s1_queries, s1_core_term = _prepare_jsearch_queries(
            shared_queries, shared_loc, shared_is_global_remote
        )
        if not s1_queries:
            log_agent_event(
                db, user_id, "WARNING",
                f"{s1_tag} Skipped — no queries resolved from active IT/Non-IT category, city, or CV filters.",
                run_id=run_id, source_tag="source_1",
            )
            return []
        log_agent_event(
            db, user_id, "INFO",
            f"{s1_tag} Running with dynamic filter queries={s1_queries} (loc={shared_loc})...",
            run_id=run_id, source_tag="source_1",
        )
        try:
            s1_jobs = await fetch_source_3_jsearch(
                cfg.jsearch_api_key,
                s1_queries,
                db=db,
                user_id=user_id,
                run_id=run_id,
                max_results=max_per_source,
                is_global_remote=shared_is_global_remote,
                quota_state=jsearch_quota_state,
                fallback_core_term=s1_core_term,
            )
            log_agent_event(
                db, user_id, "SUCCESS" if s1_jobs else "WARNING",
                f"{s1_tag} Completed — fetched {len(s1_jobs)} job(s).",
                run_id=run_id, source_tag="source_1",
            )
            return s1_jobs
        except Exception as exc:
            log_agent_event(
                db, user_id, "ERROR",
                f"{s1_tag} Failed gracefully ({type(exc).__name__}: {exc}).",
                run_id=run_id, source_tag="source_1",
            )
            return []

    async def _run_source_2_linkedin() -> List[Dict[str, Any]]:
        if not bool(cfg.enable_linkedin_public):
            return []
        s2_tag = "[Source 4: LinkedIn Public Jobs (Pakistan & Local)]"
        li_loc = "Worldwide" if shared_is_global_remote else shared_loc
        s2_keywords: List[str] = []
        active_block = (
            cfg.active_filter_block
            if getattr(cfg, "active_filter_block", "it") in ("it", "non_it")
            else "it"
        )
        if active_block == "it":
            for broad_kw in [
                "SQA Intern",
                "QA Intern",
                "Software Engineer Intern",
                "IT Intern",
                "Junior Developer",
            ]:
                if broad_kw.lower() not in [x.lower() for x in s2_keywords]:
                    s2_keywords.append(broad_kw)
        for q in shared_queries:
            cleaned_kw = (
                re.sub(rf"\s+{re.escape(shared_loc)}$", "", q, flags=re.IGNORECASE).strip()
                if not shared_is_global_remote
                else q
            )
            if cleaned_kw and cleaned_kw.lower() not in [x.lower() for x in s2_keywords]:
                s2_keywords.append(cleaned_kw)
        s2_keywords = s2_keywords[:5]
        if not s2_keywords:
            log_agent_event(
                db, user_id, "WARNING",
                f"{s2_tag} Skipped — no queries resolved from active IT/Non-IT category, city, or CV filters.",
                run_id=run_id, source_tag="source_2",
            )
            return []
        log_agent_event(
            db, user_id, "INFO",
            f"{s2_tag} Running with expanded keywords={s2_keywords} (location={li_loc}, fallback=Pakistan, pages=0/25)...",
            run_id=run_id, source_tag="source_2",
        )
        try:
            s2_jobs = await fetch_source_2_linkedin(s2_keywords, location=li_loc)
            log_agent_event(
                db, user_id, "SUCCESS" if s2_jobs else "WARNING",
                f"{s2_tag} Completed — fetched {len(s2_jobs)} job(s).",
                run_id=run_id, source_tag="source_2",
            )
            return s2_jobs
        except Exception as exc:
            log_agent_event(
                db, user_id, "ERROR",
                f"{s2_tag} Failed gracefully ({type(exc).__name__}: {exc}).",
                run_id=run_id, source_tag="source_2",
            )
            return []

    async def _run_source_3_ai_web_search() -> List[Dict[str, Any]]:
        if not bool(getattr(cfg, "enable_ai_web_search", False)):
            return []
        s3_tag = "[Source 2: Search API + Groq (Tavily / Serper)]"
        try:
            s3_jobs, status_info = await fetch_source_3_ai_web_search(
                db=db,
                user_id=user_id,
                cfg=cfg,
                cvs=cvs,
                queries=shared_queries,
                location=shared_loc,
                run_id=run_id,
                max_results=min(20, max_per_source),
            )
            ai_web_search_status.update(status_info)
            if status_info.get("status") == "ok":
                log_agent_event(
                    db, user_id, "SUCCESS" if s3_jobs else "WARNING",
                    f"{s3_tag} Completed — fetched {len(s3_jobs)} job(s).",
                    run_id=run_id, source_tag="source_3",
                )
            return s3_jobs
        except Exception as exc:
            ai_web_search_status.update({"status": "error", "reason": f"{type(exc).__name__}: {exc}"})
            log_agent_event(
                db, user_id, "ERROR",
                f"{s3_tag} Failed gracefully ({type(exc).__name__}: {exc}).",
                run_id=run_id, source_tag="source_3",
            )
            return []

    async def _run_source_4_llm_web_search() -> List[Dict[str, Any]]:
        if not bool(getattr(cfg, "enable_llm_web_search", False)):
            return []
        s4_tag = "[Source 3: Web Search + LLM (Groq)]"
        try:
            s4_jobs, status_info = await fetch_source_4_llm_web_search(
                db=db,
                user_id=user_id,
                cfg=cfg,
                cvs=cvs,
                queries=shared_queries,
                location=shared_loc,
                run_id=run_id,
                max_results=35,
                force_refresh=force_refresh,
            )
            llm_web_search_status.update(status_info)
            if status_info.get("status") == "ok":
                log_agent_event(
                    db, user_id, "SUCCESS" if s4_jobs else "WARNING",
                    f"{s4_tag} Completed — fetched {len(s4_jobs)} job(s).",
                    run_id=run_id, source_tag="source_4",
                )
            return s4_jobs
        except Exception as exc:
            llm_web_search_status.update({"status": "error", "reason": f"{type(exc).__name__}: {exc}"})
            log_agent_event(
                db, user_id, "ERROR",
                f"{s4_tag} Failed gracefully ({type(exc).__name__}: {exc}).",
                run_id=run_id, source_tag="source_4",
            )
            return []

    async def _run_source_5_jobspy() -> List[Dict[str, Any]]:
        if not bool(getattr(cfg, "enable_jobspy_public", False)):
            return []
        s5_tag = "[Source 5: JobSpy Public (Indeed & Glassdoor)]"
        try:
            s5_jobs, status_info = await fetch_jobspy_public(
                db=db,
                user_id=user_id,
                cfg=cfg,
                cvs=cvs,
                queries=shared_queries,
                location=shared_loc,
                is_global_remote=shared_is_global_remote,
                run_id=run_id,
                max_results=max(35, max_per_source),
            )
            jobspy_public_status.update(status_info)
            if status_info.get("status") == "ok":
                log_agent_event(
                    db, user_id, "SUCCESS" if s5_jobs else "WARNING",
                    f"{s5_tag} Completed — fetched {len(s5_jobs)} job(s).",
                    run_id=run_id, source_tag="source_5",
                )
            return s5_jobs
        except Exception as exc:
            jobspy_public_status.update({"status": "error", "reason": f"{type(exc).__name__}: {exc}"})
            log_agent_event(
                db, user_id, "ERROR",
                f"{s5_tag} Failed gracefully ({type(exc).__name__}: {exc}).",
                run_id=run_id, source_tag="source_5",
            )
            return []

    async def _run_source_6_global_remote() -> List[Dict[str, Any]]:
        if not bool(getattr(cfg, "enable_global_apis", False)):
            return []
        s6_tag = "[Source 6: Global Remote API]"
        log_agent_event(db, user_id, "INFO", f"{s6_tag} Running...", run_id=run_id, source_tag="source_6")
        try:
            s6_jobs = await fetch_source_1_global()
            log_agent_event(
                db, user_id, "SUCCESS" if s6_jobs else "WARNING",
                f"{s6_tag} Completed — fetched {len(s6_jobs)} job(s).",
                run_id=run_id, source_tag="source_6",
            )
            return s6_jobs
        except Exception as exc:
            log_agent_event(
                db, user_id, "ERROR",
                f"{s6_tag} Failed gracefully ({type(exc).__name__}: {exc}).",
                run_id=run_id, source_tag="source_6",
            )
            return []

    # Execute all enabled sources in parallel; merge strictly in priority order:
    # Source 1 (jsearch) -> Source 2 (linkedin_public) -> Source 3 (ai_web_search) -> Source 4 (llm_web_search) -> Source 5 (jobspy_public) -> Source 6 (Global Remote API)
    s1_jobs, s2_jobs, s3_jobs, s4_jobs, s5_jobs, s6_jobs = await asyncio.gather(
        _run_source_1_jsearch(),
        _run_source_2_linkedin(),
        _run_source_3_ai_web_search(),
        _run_source_4_llm_web_search(),
        _run_source_5_jobspy(),
        _run_source_6_global_remote(),
    )
    raw_jobs.extend(s1_jobs)
    raw_jobs.extend(s2_jobs)
    raw_jobs.extend(s3_jobs)
    raw_jobs.extend(s4_jobs)
    raw_jobs.extend(s5_jobs)
    raw_jobs.extend(s6_jobs)

    # Preload existing DB jobs for 2-layer cross-source deduplication
    existing_jobs = db.query(Job.apply_url, Job.title, Job.company, Job.source, Job.source_job_id).filter(
        Job.user_id == user_id
    ).all()
    existing_norm_urls = {normalize_job_url(r.apply_url) for r in existing_jobs if r.apply_url}
    existing_fingerprints = {
        normalize_job_fingerprint(r.title, r.company)
        for r in existing_jobs
        if r.title
    }
    existing_source_keys = {(r.source, r.source_job_id) for r in existing_jobs if r.source and r.source_job_id}

    candidate_new_jobs: List[Dict[str, Any]] = []
    seen_in_batch = set()
    seen_norm_urls = set()
    seen_fingerprints = set()
    drop_counts = {
        "missing_url": 0,
        "expired_deadline": 0,
        "duplicate_id": 0,
        "filter_mismatch": 0,
        "db_error": 0,
    }
    s5_persist = {
        "fetched": len(s5_jobs),
        "duplicate_skipped": 0,
        "filter_dropped": 0,
        "invalid_url": 0,
        "db_error": 0,
        "saved_to_db": 0,
    }
    now_utc = datetime.now(timezone.utc)
    filter_mismatch_reasons: Dict[str, int] = {}
    sample_filter_locs: List[str] = []

    def _record_filter_mismatch(reason_key: str, sample_loc: str, src_name: str = ""):
        drop_counts["filter_mismatch"] += 1
        if src_name == "jobspy_public":
            s5_persist["filter_dropped"] += 1
        filter_mismatch_reasons[reason_key] = filter_mismatch_reasons.get(reason_key, 0) + 1
        if sample_loc and len(sample_filter_locs) < 3 and sample_loc not in sample_filter_locs:
            sample_filter_locs.append(sample_loc)

    for item in raw_jobs:
        url = (item.get("apply_url") or "").strip()
        title = (item.get("title") or "").strip()
        company = (item.get("company") or "Unknown").strip()
        source = (item.get("source") or "web").strip()
        desc = (item.get("description") or "").strip()
        if not url or not title:
            drop_counts["missing_url"] += 1
            if source == "jobspy_public":
                s5_persist["invalid_url"] += 1
            continue

        exp_dt = _parse_utc_datetime(
            item.get("expiration_timestamp"),
            item.get("expiration_datetime_utc") or item.get("deadline"),
        )
        if exp_dt is not None and exp_dt < now_utc:
            drop_counts["expired_deadline"] += 1
            if source == "jobspy_public":
                s5_persist["filter_dropped"] += 1
            continue

        source_job_id = make_source_job_id(source, item.get("source_job_id"), url, title, company)
        batch_key = (source, source_job_id)
        norm_url = normalize_job_url(url)
        fingerprint = normalize_job_fingerprint(title, company)

        # 2-Layer Cross-Source Deduplication (priority: jsearch -> linkedin -> ai_web_search)
        if (
            batch_key in seen_in_batch
            or batch_key in existing_source_keys
            or (norm_url and (norm_url in seen_norm_urls or norm_url in existing_norm_urls))
            or (fingerprint and (fingerprint in seen_fingerprints or fingerprint in existing_fingerprints))
        ):
            drop_counts["duplicate_id"] += 1
            if source == "jobspy_public":
                s5_persist["duplicate_skipped"] += 1
            continue

        seen_in_batch.add(batch_key)
        if norm_url:
            seen_norm_urls.add(norm_url)
        if fingerprint:
            seen_fingerprints.add(fingerprint)

        meta = classify_job(title, desc)
        is_intern_or_trainee = meta["job_type"] in ["Internship", "Trainee"]

        job_loc = item.get("location", "Remote")
        in_karachi = is_karachi_location(job_loc, title, desc)
        is_it = is_it_related_job(title, desc)

        if getattr(cfg, "karachi_freshers_interns_only", False):
            if not (in_karachi and is_it and meta["is_fresher_friendly"]):
                _record_filter_mismatch("karachi_freshers_interns_only", str(job_loc), source)
                continue
        elif getattr(cfg, "karachi_it_jobs_only", False):
            if not (in_karachi and is_it):
                _record_filter_mismatch("karachi_it_jobs_only", str(job_loc), source)
                continue
        else:
            if is_intern_or_trainee and not cfg.include_internships_trainee:
                _record_filter_mismatch("internships_disabled", str(job_loc), source)
                continue
            if not is_intern_or_trainee and not cfg.include_regular_jobs:
                _record_filter_mismatch("regular_jobs_disabled", str(job_loc), source)
                continue
            if cfg.paid_internships_only and is_intern_or_trainee and meta["stipend_status"] == "Unpaid":
                _record_filter_mismatch("paid_internships_only", str(job_loc), source)
                continue

        candidate_new_jobs.append({
            "source": source,
            "source_job_id": source_job_id,
            "title": title,
            "company": company,
            "location": job_loc,
            "description": desc or f"{title} at {company}. No detailed description provided by source API.",
            "apply_url": url,
            "posted_at": item.get("posted_at"),
            "deadline": item.get("deadline"),
            **meta,
        })

    ai_matches_map = await compute_ai_batch_matches(cfg, cvs, candidate_new_jobs)

    added_count = 0
    s4_saved_new = 0
    matched_for_alert: List[Job] = []
    db_error_samples: List[str] = []

    for idx, cjob in enumerate(candidate_new_jobs):
        match = ai_matches_map.get(idx) or compute_match_score(cjob["title"], cjob["description"], cvs)

        new_job = Job(
            user_id=user_id,
            source=cjob["source"],
            source_job_id=cjob["source_job_id"],
            title=cjob["title"],
            company=cjob["company"],
            location=cjob["location"],
            description=cjob["description"],
            apply_url=cjob["apply_url"],
            posted_at=cjob.get("posted_at"),
            deadline=cjob.get("deadline"),
            job_type=cjob["job_type"],
            stipend_status=cjob["stipend_status"],
            work_mode=cjob["work_mode"],
            is_fresher_friendly=cjob["is_fresher_friendly"],
            match_score=match["score"],
            best_cv_name=match["best_cv_name"],
            match_reason=match["reason"],
            missing_skills=match.get("missing_skills", ""),
            status="new",
        )
        try:
            with db.begin_nested():
                db.add(new_job)
                db.flush()
            added_count += 1
            if cjob["source"] == "llm_web_search":
                s4_saved_new += 1
            elif cjob["source"] == "jobspy_public":
                s5_persist["saved_to_db"] += 1
            if match["score"] >= (cfg.min_match_score or 45):
                matched_for_alert.append(new_job)
        except Exception as db_exc:
            drop_counts["db_error"] += 1
            if cjob["source"] == "jobspy_public":
                s5_persist["db_error"] += 1
            err_msg = f"{type(db_exc).__name__}: {str(db_exc)[:160]}"
            if len(db_error_samples) < 2 and err_msg not in db_error_samples:
                db_error_samples.append(err_msg)

    now = datetime.utcnow()
    interval_secs = cfg.scan_interval_seconds or 7200
    cfg.last_run_at = now.strftime("%Y-%m-%d %H:%M UTC")
    cfg.next_run_at = (now + timedelta(seconds=interval_secs)).strftime("%Y-%m-%d %H:%M UTC")
    try:
        db.commit()
    except Exception as commit_exc:
        db.rollback()
        drop_counts["db_error"] += added_count
        added_count = 0
        s4_saved_new = 0
        s5_persist["db_error"] += s5_persist["saved_to_db"]
        s5_persist["saved_to_db"] = 0
        matched_for_alert = []
        err_msg = f"commit {type(commit_exc).__name__}: {str(commit_exc)[:180]}"
        db_error_samples.append(err_msg)

    if bool(getattr(cfg, "enable_jobspy_public", False)):
        jobspy_public_status["persistence"] = dict(s5_persist)
        log_agent_event(
            db,
            user_id,
            "SUCCESS" if s5_persist["saved_to_db"] > 0 else "WARNING",
            (
                f"[Source 5: JobSpy Public (Indeed & Glassdoor)] [DIAG S5-PERSIST] "
                f"fetched={s5_persist['fetched']}, "
                f"duplicate_skipped={s5_persist['duplicate_skipped']}, "
                f"filter_dropped={s5_persist['filter_dropped']}, "
                f"invalid_url={s5_persist['invalid_url']}, "
                f"saved_to_db={s5_persist['saved_to_db']}"
            ),
            run_id=run_id,
            source_tag="source_5",
        )

    if isinstance(llm_web_search_status.get("funnel"), dict):
        s4_funnel = llm_web_search_status["funnel"]
        s4_funnel["saved_new"] = s4_saved_new
        log_agent_event(
            db,
            user_id,
            "SUCCESS" if s4_saved_new > 0 else "INFO",
            (
                f"[Source 4: Web Search + LLM] Funnel: "
                f"raw_fetched={s4_funnel.get('raw_fetched', 0)}, "
                f"after_url_filter={s4_funnel.get('after_url_filter', 0)}, "
                f"after_dedup={s4_funnel.get('after_dedup', 0)}, "
                f"llm_extracted={s4_funnel.get('llm_extracted', 0)}, "
                f"saved_new={s4_saved_new}"
            ),
            run_id=run_id,
            source_tag="source_4",
        )

    if any(drop_counts.values()):
        reason_parts = [
            f"missing_url={drop_counts['missing_url']}",
            f"expired_deadline={drop_counts['expired_deadline']}",
            f"duplicate_id={drop_counts['duplicate_id']}",
            f"filter_mismatch={drop_counts['filter_mismatch']}",
            f"db_error={drop_counts['db_error']}",
        ]
        detail_bits: List[str] = []
        if filter_mismatch_reasons:
            fm_str = ", ".join(f"{k}={v}" for k, v in filter_mismatch_reasons.items())
            loc_note = f" (sample locations: {', '.join(sample_filter_locs)})" if sample_filter_locs else ""
            detail_bits.append(f"filter details: {fm_str}{loc_note}")
        if db_error_samples:
            detail_bits.append(f"db errors: {'; '.join(db_error_samples)}")
        detail_suffix = f" | {' | '.join(detail_bits)}" if detail_bits else ""
        log_agent_event(
            db,
            user_id,
            "ERROR" if drop_counts["db_error"] > 0 else "WARNING",
            f"Persistence drop breakdown: {', '.join(reason_parts)}{detail_suffix}",
            run_id=run_id,
            source_tag="scan",
        )

    if matched_for_alert:
        if cfg.telegram_bot_token and cfg.telegram_chat_id:
            lines = [f"🚀 <b>JobHunter AI: {len(matched_for_alert)} New Matched Jobs</b>\n"]
            for j in matched_for_alert[:8]:
                gap_note = f"\n  ⚠️ Missing Skills: {j.missing_skills}" if j.missing_skills else ""
                lines.append(
                    f"• <b>{j.title}</b> ({j.company}) — {j.match_score}% [{j.source.upper()}]{gap_note}\n  {j.apply_url}"
                )
            await send_telegram_message(cfg.telegram_bot_token, cfg.telegram_chat_id, "\n".join(lines))

        if cfg.email_enabled and cfg.smtp_email and cfg.smtp_app_password and cfg.recipient_emails:
            styled_html = build_digest_email_html(matched_for_alert)
            send_email_alert(
                smtp_email=cfg.smtp_email,
                app_password=cfg.smtp_app_password,
                recipients_str=cfg.recipient_emails,
                subject=f"JobHunter AI Digest — {len(matched_for_alert)} New Matched Jobs",
                html_body=styled_html
            )

        try:
            user_obj = db.query(User).filter(User.id == user_id).first()
            if (
                user_obj
                and bool(getattr(user_obj, "whatsapp_alerts_enabled", False))
                and (getattr(user_obj, "whatsapp_number", "") or "").strip()
            ):
                recipient_display = (
                    "Admin"
                    if (getattr(user_obj, "role", "") or "").lower() == "admin"
                    and not (getattr(user_obj, "full_name", "") or "").strip()
                    else ((getattr(user_obj, "full_name", "") or "").strip() or "Admin")
                )
                await send_whatsapp_digest(
                    user_obj.whatsapp_number,
                    matched_for_alert,
                    recipient_name=recipient_display,
                )
        except Exception as wa_err:
            print(f"[WHATSAPP DIGEST ERROR] {wa_err}")

    ai_tag = " (AI Semantic Scoring + Smart Queries)" if cfg.ai_enabled else ""
    drop_summary = (
        f" | dropped: missing_url={drop_counts['missing_url']}, "
        f"expired_deadline={drop_counts['expired_deadline']}, "
        f"duplicate_id={drop_counts['duplicate_id']}, "
        f"filter_mismatch={drop_counts['filter_mismatch']}, "
        f"db_error={drop_counts['db_error']}"
    )
    log_agent_event(
        db,
        user_id,
        "SUCCESS" if added_count > 0 else "WARNING",
        f"Scan completed{ai_tag} | Selected sources ran: {selected_sources_summary} | fetched {len(raw_jobs)} listings, saved +{added_count} new jobs, matched {len(matched_for_alert)} alerts{drop_summary}.",
        run_id=run_id,
        source_tag="scan",
    )

    return {
        "collected": {
            "total_fetched": len(raw_jobs),
            "total_added": added_count,
            "dropped": drop_counts,
            "filter_mismatch_reasons": filter_mismatch_reasons,
        },
        "notified_count": len(matched_for_alert),
        "quota_exceeded": bool(jsearch_quota_state.get("exceeded")),
        "quota_message": jsearch_quota_state.get("message") or "",
        "ai_web_search_status": ai_web_search_status,
        "llm_web_search_status": llm_web_search_status,
        "jobspy_public_status": jobspy_public_status,
    }
