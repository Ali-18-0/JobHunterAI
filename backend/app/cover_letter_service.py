import json
import re
from typing import Dict, Any, Optional
from .models import Job, CVProfile, AppSettings
from .llm_service import call_llm


def _parse_json_response(raw: str) -> Dict[str, str]:
    cleaned = (raw or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        data = json.loads(cleaned)
        return {
            "cover_letter": str(data.get("cover_letter") or "").strip(),
            "application_pitch": str(data.get("application_pitch") or "").strip(),
        }
    except Exception:
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if match:
            data = json.loads(match.group(0))
            return {
                "cover_letter": str(data.get("cover_letter") or "").strip(),
                "application_pitch": str(data.get("application_pitch") or "").strip(),
            }
        return {"cover_letter": cleaned, "application_pitch": ""}


def _build_fallback_draft(job: Job, cv: Optional[CVProfile], candidate_name: str) -> Dict[str, str]:
    cv_role = (cv.target_role if cv and cv.target_role else "Software / QA / IT")
    cv_skills = (cv.extracted_skills if cv and cv.extracted_skills else "relevant technical tools")
    exp_level = (cv.experience_level if cv and cv.experience_level else "Fresher / Entry-Level")

    pitch = (
        f"Hi {job.company} hiring team, I am {candidate_name} ({exp_level}, {cv_role}). "
        f"With hands-on skills in {cv_skills}, I am excited to contribute to the {job.title} role "
        f"and deliver reliable, high-quality work from day one."
    )

    cover_letter = (
        f"Dear Hiring Team at {job.company},\n\n"
        f"I am writing to express my strong interest in the {job.title} opportunity ({job.work_mode} / {job.job_type}). "
        f"As a {exp_level} candidate focused on {cv_role}, my background in {cv_skills} aligns closely with what you are looking for.\n\n"
        f"Through academic and practical projects, I have developed strong problem-solving habits, attention to detail, "
        f"and a collaborative mindset. I am eager to bring energy, adaptability, and consistent execution to {job.company}.\n\n"
        f"Thank you for your time and consideration. I would welcome the opportunity to discuss how I can contribute to your team.\n\n"
        f"Sincerely,\n{candidate_name}"
    )

    return {"cover_letter": cover_letter, "application_pitch": pitch}


async def generate_tailored_application(
    cfg: AppSettings,
    job: Job,
    cv: Optional[CVProfile],
    candidate_name: str,
    custom_note: str = "",
) -> Dict[str, Any]:
    cv_block = (
        f"Candidate Name: {candidate_name}\n"
        f"CV Profile Name: {cv.name if cv else 'General Profile'}\n"
        f"Target Role: {cv.target_role if cv else 'Entry-Level Tech'}\n"
        f"Experience Level: {cv.experience_level if cv and cv.experience_level else 'Fresher / Entry-Level'}\n"
        f"Skills: {cv.extracted_skills if cv and cv.extracted_skills else 'General'}\n"
        f"Summary: {(cv.ai_summary or (cv.raw_text[:800] if cv and cv.raw_text else ''))[:800]}"
    )

    job_block = (
        f"Job Title: {job.title}\n"
        f"Company: {job.company}\n"
        f"Location: {job.location or 'Not specified'} | Work Mode: {job.work_mode} | Type: {job.job_type}\n"
        f"Match Score: {job.match_score}% | Match Reason: {job.match_reason or 'N/A'}\n"
        f"Missing Skills Note: {job.missing_skills or 'None noted'}\n"
        f"Job Description:\n{(job.description or '')[:2200]}"
    )

    if not cfg or not cfg.ai_enabled:
        fallback = _build_fallback_draft(job, cv, candidate_name)
        return {**fallback, "used_ai": False}

    prompt = (
        "Write a tailored cover letter and a concise application pitch for this candidate and job.\n"
        "Rules:\n"
        "- Stay truthful to the candidate's CV; never invent fake years of experience or fake degrees.\n"
        "- If experience level is Fresher / Entry-Level / Intern / Trainee, frame eagerness to learn, project readiness, and core skills naturally.\n"
        "- Keep cover_letter crisp, clear, and around 3-4 short paragraphs.\n"
        "- Keep application_pitch under 90 words (ideal for quick portals, email outreach, or recruiter messages).\n"
        "- Return STRICT JSON only:\n"
        '{"cover_letter": "...", "application_pitch": "..."}\n\n'
        f"{cv_block}\n\n{job_block}\n"
        f"Additional User Note: {custom_note or 'None'}"
    )

    try:
        raw_reply = await call_llm(
            provider=cfg.ai_provider,
            api_key=cfg.ai_api_key,
            model=cfg.ai_model,
            prompt=prompt,
            system_instruction="You are an expert career coach and technical application writer. Output valid JSON only.",
            json_mode=True,
        )
        parsed = _parse_json_response(raw_reply)
        if not parsed["cover_letter"]:
            fallback = _build_fallback_draft(job, cv, candidate_name)
            return {**fallback, "used_ai": False}
        if not parsed["application_pitch"]:
            parsed["application_pitch"] = _build_fallback_draft(job, cv, candidate_name)["application_pitch"]
        return {**parsed, "used_ai": True}
    except Exception as e:
        print(f"[STAGE 4 COVER LETTER FALLBACK] {e}")
        fallback = _build_fallback_draft(job, cv, candidate_name)
        return {**fallback, "used_ai": False}
