import httpx
from typing import List, Dict

async def fetch_greenhouse_jobs(board_token: str) -> List[Dict]:
    url = f"https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs?content=true"
    jobs = []
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(url)
            if resp.status_code != 200:
                return []
            data = resp.json()
            for item in data.get("jobs", []):
                location = item.get("location", {}).get("name", "Not specified")
                jobs.append({
                    "source": "greenhouse",
                    "source_job_id": f"{board_token}_{item.get('id')}",
                    "title": item.get("title", ""),
                    "company": board_token.capitalize(),
                    "location": location,
                    "description": item.get("content", ""),
                    "apply_url": item.get("absolute_url", ""),
                    "posted_at": item.get("updated_at", None),
                    "deadline": None,
                })
    except Exception:
        return []
    return jobs