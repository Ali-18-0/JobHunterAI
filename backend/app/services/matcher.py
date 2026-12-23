from sqlalchemy.orm import Session
from ..models import Job, CVProfile

def calculate_match_score(job: Job, cv: CVProfile) -> tuple[float, str]:
    job_text = f"{job.title} {job.description or ''} {job.job_type}".lower()
    cv_skills = [s.strip().lower() for s in (cv.extracted_skills or "").split(",") if s.strip()]
    role_words = [w.strip().lower() for w in (cv.target_role or "").split() if len(w.strip()) > 2]

    matched_skills = [s for s in cv_skills if s in job_text]
    matched_role_words = [w for w in role_words if w in job_text]

    skill_score = (len(matched_skills) / max(len(cv_skills), 1)) * 65.0 if cv_skills else 20.0
    role_score = min(len(matched_role_words) * 10.0, 25.0)
    fresher_bonus = 10.0 if job.is_fresher_friendly else 0.0

    total_score = round(min(skill_score + role_score + fresher_bonus, 99.0), 1)
    if matched_skills:
        reason = f"Matched skills: {', '.join(matched_skills[:6])}"
    elif matched_role_words:
        reason = f"Role alignment: {', '.join(matched_role_words[:4])}"
    else:
        reason = "General IT / Entry-level alignment"

    return total_score, reason

def match_all_jobs_with_cvs(db: Session, user_id: int) -> dict:
    cvs = db.query(CVProfile).filter(CVProfile.user_id == user_id, CVProfile.is_active == True).all()
    jobs = db.query(Job).filter(Job.user_id == user_id, Job.is_active == True).all()

    if not cvs:
        for j in jobs:
            j.match_score = 35.0 if j.is_fresher_friendly else 20.0
            j.best_cv_name = "No CV Uploaded"
            j.match_reason = "Upload a CV to calculate personalized skill match"
        db.commit()
        return {"matched": len(jobs), "note": "No CVs uploaded yet"}

    strong_count = 0
    for job in jobs:
        best_score = -1.0
        best_cv = None
        best_reason = ""

        for cv in cvs:
            score, reason = calculate_match_score(job, cv)
            if score > best_score:
                best_score = score
                best_cv = cv.name
                best_reason = reason

        job.match_score = best_score
        job.best_cv_name = best_cv
        job.match_reason = best_reason
        if best_score >= 45.0:
            strong_count += 1

    db.commit()
    return {"matched": strong_count, "total_evaluated": len(jobs)}