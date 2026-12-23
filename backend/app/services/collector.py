import httpx
import re
from bs4 import BeautifulSoup
from sqlalchemy.orm import Session
from ..models import Job, AppSettings

FRESHER_KEYWORDS = [
    "intern", "internship", "trainee", "junior", "entry level",
    "entry-level", "fresh", "graduate", "associate", "sqa", "qa"
]

INTERN_KEYWORDS = [
    "intern", "internship", "trainee", "apprentice", "summer intern", "graduate trainee"
]

def detect_job_type(title: str, raw_type: str = "") -> str:
    combined = f"{title} {raw_type}".lower()
    if any(k in combined for k in ["intern", "internship", "apprentice"]):
        return "Internship"
    if "trainee" in combined:
        return "Trainee"
    if "part" in combined:
        return "Part-time"
    if "contract" in combined:
        return "Contract"
    return "Full-time"

def detect_stipend_status(text: str, job_type: str) -> str:
    t = text.lower()
    if any(k in t for k in ["unpaid", "without pay", "no stipend", "volunteer"]):
        return "Unpaid"
    if any(k in t for k in ["stipend", "paid internship", "pkr", "rs.", "salary", "compensation", "$"]):
        return "Paid"
    return "Not specified" if job_type in ["Internship", "Trainee"] else "Salaried"

def detect_work_mode(location: str, title: str, desc: str) -> str:
    combined = f"{location} {title} {desc}".lower()
    if "hybrid" in combined:
        return "Hybrid"
    if "remote" in combined or "worldwide" in combined or "anywhere" in combined:
        return "Remote"
    return "On-site"

def is_fresher(title: str, desc: str) -> bool:
    combined = f"{title} {desc}".lower()
    return any(k in combined for k in FRESHER_KEYWORDS)

def should_keep_job(job_type: str, stipend_status: str, cfg: AppSettings) -> bool:
    is_intern_or_trainee = job_type in ["Internship", "Trainee"]
    if is_intern_or_trainee and not cfg.include_internships_trainee:
        return False
    if not is_intern_or_trainee and not cfg.include_regular_jobs:
        return False
    if is_intern_or_trainee and cfg.paid_internships_only and stipend_status == "Unpaid":
        return False
    return True

def upsert_job(db: Session, user_id: int, job_data: dict, cfg: AppSettings) -> bool:
    if not should_keep_job(job_data["job_type"], job_data["stipend_status"], cfg):
        return False

    exists = db.query(Job).filter(
        Job.user_id == user_id,
        Job.source == job_data["source"],
        Job.source_job_id == str(job_data["source_job_id"])
    ).first()
    if exists:
        return False

    job = Job(user_id=user_id, **job_data)
    db.add(job)
    return True

# --- SOURCE 1: Global Remote APIs (Remotive + Arbeitnow) ---
async def fetch_remotive_jobs(db: Session, user_id: int, cfg: AppSettings) -> int:
    url = "https://remotive.com/api/remote-jobs?category=software-dev&limit=25"
    added = 0
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            res = await client.get(url)
            res.raise_for_status()
            jobs = res.json().get("jobs", [])

        for item in jobs:
            title = item.get("title", "")
            desc = item.get("description", "")[:1500]
            loc = item.get("candidate_required_location", "Remote")
            j_type = detect_job_type(title, item.get("job_type", ""))
            stipend = detect_stipend_status(f"{title} {desc}", j_type)

            if upsert_job(db, user_id, {
                "source": "remotive",
                "source_job_id": str(item.get("id")),
                "title": title,
                "company": item.get("company_name", "Unknown"),
                "location": loc,
                "work_mode": detect_work_mode(loc, title, desc),
                "job_type": j_type,
                "stipend_status": stipend,
                "category": item.get("category", "Software Development"),
                "is_fresher_friendly": is_fresher(title, desc),
                "description": desc,
                "apply_url": item.get("url", ""),
                "posted_at": item.get("publication_date", ""),
            }, cfg):
                added += 1
        db.commit()
    except Exception as e:
        print(f"[User {user_id} | Remotive Error] {e}")
    return added

async def fetch_arbeitnow_jobs(db: Session, user_id: int, cfg: AppSettings) -> int:
    url = "https://www.arbeitnow.com/api/job-board-api"
    added = 0
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            res = await client.get(url)
            res.raise_for_status()
            jobs = res.json().get("data", [])[:30]

        for item in jobs:
            title = item.get("title", "")
            desc = item.get("description", "")[:1500]
            loc = item.get("location", "Remote / Global")
            j_type = detect_job_type(title, " ".join(item.get("job_types", [])))
            stipend = detect_stipend_status(f"{title} {desc}", j_type)

            if upsert_job(db, user_id, {
                "source": "arbeitnow",
                "source_job_id": str(item.get("slug")),
                "title": title,
                "company": item.get("company_name", "Unknown"),
                "location": loc,
                "work_mode": "Remote" if item.get("remote") else detect_work_mode(loc, title, desc),
                "job_type": j_type,
                "stipend_status": stipend,
                "category": "Software / IT",
                "is_fresher_friendly": is_fresher(title, desc),
                "description": desc,
                "apply_url": item.get("url", ""),
                "posted_at": str(item.get("created_at", "")),
            }, cfg):
                added += 1
        db.commit()
    except Exception as e:
        print(f"[User {user_id} | Arbeitnow Error] {e}")
    return added

# --- SOURCE 2: LinkedIn Public Guest Jobs ---
async def fetch_linkedin_public_jobs(db: Session, user_id: int, cfg: AppSettings) -> int:
    if not cfg.enable_linkedin_public:
        return 0

    keywords_list = [k.strip() for k in (cfg.linkedin_keywords or "").split(",") if k.strip()]
    if not keywords_list:
        keywords_list = ["SQA", "Software Intern", "Python Developer"]

    added = 0
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    }

    async with httpx.AsyncClient(timeout=20.0, headers=headers) as client:
        for kw in keywords_list[:4]:
            try:
                url = "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search"
                params = {"keywords": kw, "location": "Pakistan", "start": 0}
                res = await client.get(url, params=params)
                if res.status_code != 200:
                    continue

                soup = BeautifulSoup(res.text, "html.parser")
                cards = soup.find_all("li")

                for card in cards[:12]:
                    title_el = card.find("h3", class_="base-search-card__title")
                    comp_el = card.find("h4", class_="base-search-card__subtitle")
                    loc_el = card.find("span", class_="job-search-card__location")
                    link_el = card.find("a", class_="base-card__full-link")
                    time_el = card.find("time")

                    if not (title_el and link_el):
                        continue

                    title = title_el.get_text(strip=True)
                    company = comp_el.get_text(strip=True) if comp_el else "LinkedIn Employer"
                    loc = loc_el.get_text(strip=True) if loc_el else "Pakistan"
                    apply_url = link_el.get("href", "").split("?")[0]

                    id_match = re.search(r"-(\d+)$", apply_url)
                    job_id = id_match.group(1) if id_match else apply_url[-25:]

                    j_type = detect_job_type(title)
                    stipend = detect_stipend_status(title, j_type)

                    if upsert_job(db, user_id, {
                        "source": "linkedin",
                        "source_job_id": f"li_{job_id}",
                        "title": title,
                        "company": company,
                        "location": loc,
                        "work_mode": detect_work_mode(loc, title, ""),
                        "job_type": j_type,
                        "stipend_status": stipend,
                        "category": "LinkedIn Pakistan / IT",
                        "is_fresher_friendly": is_fresher(title, kw),
                        "description": f"LinkedIn Public Listing for search keyword: {kw}. Location: {loc}.",
                        "apply_url": apply_url,
                        "posted_at": time_el.get("datetime", "") if time_el else "Recent",
                    }, cfg):
                        added += 1
            except Exception as e:
                print(f"[User {user_id} | LinkedIn Public Error for '{kw}'] {e}")
    db.commit()
    return added

# --- SOURCE 3: JSearch (RapidAPI) ---
async def fetch_jsearch_jobs(db: Session, user_id: int, cfg: AppSettings) -> int:
    if not cfg.enable_jsearch or not cfg.jsearch_api_key.strip():
        return 0

    queries = [q.strip() for q in (cfg.jsearch_queries or "").split(",") if q.strip()]
    if not queries:
        queries = ["Software Quality Assurance Karachi", "Software Engineer Intern Karachi"]

    added = 0
    headers = {
        "X-RapidAPI-Key": cfg.jsearch_api_key.strip(),
        "X-RapidAPI-Host": "jsearch.p.rapidapi.com"
    }

    async with httpx.AsyncClient(timeout=25.0) as client:
        for q in queries[:3]:
            try:
                res = await client.get(
                    "https://jsearch.p.rapidapi.com/search",
                    headers=headers,
                    params={"query": q, "page": "1", "num_pages": "1"}
                )
                if res.status_code != 200:
                    continue
                items = res.json().get("data", [])
                for item in items[:15]:
                    title = item.get("job_title", "")
                    desc = (item.get("job_description") or "")[:1500]
                    city = item.get("job_city") or ""
                    country = item.get("job_country") or ""
                    loc = f"{city}, {country}".strip(", ") or "Pakistan / Remote"
                    j_type = detect_job_type(title, item.get("job_employment_type", ""))
                    stipend = detect_stipend_status(f"{title} {desc}", j_type)
                    is_remote = item.get("job_is_remote", False)

                    if upsert_job(db, user_id, {
                        "source": "jsearch",
                        "source_job_id": str(item.get("job_id")),
                        "title": title,
                        "company": item.get("employer_name", "Unknown"),
                        "location": loc,
                        "work_mode": "Remote" if is_remote else detect_work_mode(loc, title, desc),
                        "job_type": j_type,
                        "stipend_status": stipend,
                        "category": "JSearch / LinkedIn / Glassdoor",
                        "is_fresher_friendly": is_fresher(title, desc),
                        "description": desc,
                        "apply_url": item.get("job_apply_link") or item.get("job_google_link") or "",
                        "posted_at": item.get("job_posted_at_datetime_utc", ""),
                    }, cfg):
                        added += 1
            except Exception as e:
                print(f"[User {user_id} | JSearch Error for '{q}'] {e}")
    db.commit()
    return added

async def run_job_collection(db: Session, user_id: int) -> dict:
    cfg = db.query(AppSettings).filter(AppSettings.user_id == user_id).first()
    if not cfg:
        cfg = AppSettings(user_id=user_id)
        db.add(cfg)
        db.commit()

    remotive_count = 0
    arbeitnow_count = 0
    if cfg.enable_global_apis:
        remotive_count = await fetch_remotive_jobs(db, user_id, cfg)
        arbeitnow_count = await fetch_arbeitnow_jobs(db, user_id, cfg)

    linkedin_count = await fetch_linkedin_public_jobs(db, user_id, cfg)
    jsearch_count = await fetch_jsearch_jobs(db, user_id, cfg)

    return {
        "remotive_added": remotive_count,
        "arbeitnow_added": arbeitnow_count,
        "linkedin_added": linkedin_count,
        "jsearch_added": jsearch_count,
        "total_added": remotive_count + arbeitnow_count + linkedin_count + jsearch_count
    }