import httpx
from typing import List, Dict
from datetime import datetime

async def fetch_lever_jobs(company_slug: str) -> List[Dict]:
    url = f"https://api.lever.co/v0/postings/{company_slug}?mode=json"
    jobs = []
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(url)
            if resp.status_code != 200:
                return []
            data = resp.json()
            for item in data:
                cats = item.get("categories", {})
                location = cats.get("location", "Not specified")
                created_ms = item.get("createdAt")
                posted_at = datetime.utcfromtimestamp(created_ms / 1000).isoformat() if created_ms else None
                jobs.append({
                    "source": "lever",
                    "source_job_id": f"{company_slug}_{item.get('id')}",
                    "title": item.get("text", ""),
                    "company": company_slug.capitalize(),
                    "location": location,
                    "description": item.get("descriptionPlain", ""),
                    "apply_url": item.get("hostedUrl", ""),
                    "posted_at": posted_at,
                    "deadline": None,
                })
    except Exception:
        return []
    return jobs