import httpx
from typing import List, Dict

async def fetch_remotive_jobs() -> List[Dict]:
    url = "https://remotive.com/api/remote-jobs?limit=60"
    jobs = []
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(url)
            if resp.status_code != 200:
                return []
            data = resp.json()
            for item in data.get("jobs", []):
                jobs.append({
                    "source": "remotive",
                    "source_job_id": str(item.get("id")),
                    "title": item.get("title", ""),
                    "company": item.get("company_name", "Unknown"),
                    "location": item.get("candidate_required_location", "Worldwide Remote"),
                    "description": item.get("description", ""),
                    "apply_url": item.get("url", ""),
                    "posted_at": item.get("publication_date", None),
                    "deadline": None,
                    "salary_hint": item.get("salary", "")
                })
    except Exception:
        return []
    return jobs