import httpx
from typing import List, Dict

async def fetch_ashby_jobs(board_name: str) -> List[Dict]:
    url = f"https://api.ashbyhq.com/posting-api/job-board/{board_name}"
    jobs = []
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(url)
            if resp.status_code != 200:
                return []
            data = resp.json()
            for item in data.get("jobs", []):
                jobs.append({
                    "source": "ashby",
                    "source_job_id": f"{board_name}_{item.get('id')}",
                    "title": item.get("title", ""),
                    "company": board_name.capitalize(),
                    "location": item.get("location", "Not specified"),
                    "description": item.get("descriptionPlain", item.get("descriptionHtml", "")),
                    "apply_url": item.get("jobUrl", item.get("applyUrl", "")),
                    "posted_at": item.get("publishedAt", None),
                    "deadline": None,
                })
    except Exception:
        return []
    return jobs