import json
import os
import re
from typing import Any, Dict, List, Optional
import fitz  # PyMuPDF
from docx import Document

from .llm_service import call_llm

COMMON_SKILLS = [
    "python", "java", "javascript", "typescript", "c++", "c#", "c", "sql",
    "postgresql", "mysql", "sqlite", "mongodb", "react", "node.js", "nodejs",
    "express", "fastapi", "django", "flask", "html", "css", "tailwind",
    "playwright", "selenium", "cypress", "postman", "api testing", "manual testing",
    "automation testing", "sqa", "quality assurance", "jira", "git", "github",
    "docker", "aws", "azure", "linux", "rest api", "graphql", "machine learning",
    "artificial intelligence", "data analysis", "excel", "power bi", "figma"
]


def extract_text_from_file(file_path: str) -> str:
    ext = os.path.splitext(file_path)[1].lower()
    text_chunks = []
    if ext == ".pdf":
        with fitz.open(file_path) as doc:
            for page in doc:
                text_chunks.append(page.get_text("text"))
    elif ext == ".docx":
        doc = Document(file_path)
        for para in doc.paragraphs:
            if para.text.strip():
                text_chunks.append(para.text.strip())
    return "\n".join(text_chunks).strip()


def extract_skills(raw_text: str) -> List[str]:
    """Rule-based keyword extractor (always kept active as instant fallback)."""
    if not raw_text:
        return []
    lower_text = raw_text.lower()
    found = []
    for skill in COMMON_SKILLS:
        pattern = r"(?<![a-z0-9])" + re.escape(skill) + r"(?![a-z0-9])"
        if re.search(pattern, lower_text):
            found.append(skill.upper() if len(skill) <= 3 else skill.title())
    return sorted(list(set(found)))


def _fallback_cv_analysis(raw_text: str, target_role: str) -> Dict[str, Any]:
    skills = extract_skills(raw_text)
    lower = (raw_text or "").lower()

    if any(k in lower for k in ["intern", "student", "semester", "undergraduate", "fresher", "fresh graduate", "bs ", "bscs"]):
        exp_level = "Fresher / Intern"
    elif any(k in lower for k in ["1 year", "2 years", "junior"]):
        exp_level = "Junior (1-2 Years)"
    else:
        exp_level = "Entry-Level / General"

    role_clean = (target_role or "Software Engineer").strip()
    top_skills = skills[:3]
    queries = [role_clean]
    if top_skills:
        queries.append(f"{role_clean} {top_skills[0]}")
    if "intern" in exp_level.lower():
        queries.append(f"{role_clean} Intern")

    summary = (
        f"Rule-based profile for {role_clean} ({exp_level}). "
        f"Key skills: {', '.join(skills[:8]) if skills else 'General IT'}."
    )

    return {
        "skills": skills,
        "experience_level": exp_level,
        "summary": summary,
        "search_queries": list(dict.fromkeys(queries)),
        "used_ai": False,
    }


def _parse_json_safely(raw_reply: str) -> Dict[str, Any]:
    text = (raw_reply or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except Exception:
        match = re.search(r"\{.*\}", text, flags=re.DOTALL)
        if match:
            return json.loads(match.group(0))
        raise ValueError("LLM did not return valid JSON.")


async def analyze_cv_with_ai(
    raw_text: str,
    target_role: str,
    ai_enabled: bool = False,
    ai_provider: str = "groq",
    ai_api_key: str = "",
    ai_model: str = "auto",
) -> Dict[str, Any]:
    """
    Stage 2: Deep Semantic CV Analyzer & Smart Search Query Generator.
    Uses LLM when enabled; automatically falls back to rule-based parser if AI is off or fails.
    """
    fallback = _fallback_cv_analysis(raw_text, target_role)
    if not ai_enabled:
        return fallback
    if (ai_provider or "").lower() != "ollama" and not (ai_api_key or "").strip():
        return fallback
    if not (raw_text or "").strip():
        return fallback

    system_instruction = (
        "You are an expert technical recruiter and ATS CV parser. "
        "Analyze the candidate's resume accurately without inventing fake experience. "
        "Return ONLY valid JSON with exact keys: "
        '"skills" (array of 8-20 clean technical & domain skills), '
        '"experience_level" (string, e.g. "Fresher / Intern", "Junior (1-2 yrs)", "Mid-Level"), '
        '"summary" (2 concise sentences summarizing strengths, degree/projects, and best-fit roles), '
        '"search_queries" (array of 4-5 high-yield job search titles/queries tailored to this candidate).'
    )

    prompt = (
        f"Target Role Preference: {target_role}\n\n"
        f"Candidate Resume Text:\n{raw_text[:6500]}"
    )

    try:
        reply = await call_llm(
            provider=ai_provider,
            api_key=ai_api_key,
            model=ai_model or "auto",
            prompt=prompt,
            system_instruction=system_instruction,
            json_mode=True,
        )
        parsed = _parse_json_safely(reply)

        ai_skills = [str(s).strip() for s in parsed.get("skills", []) if str(s).strip()]
        merged_skills = sorted(list(dict.fromkeys(ai_skills + fallback["skills"])))[:25]

        exp_level = str(parsed.get("experience_level") or fallback["experience_level"]).strip()
        summary = str(parsed.get("summary") or fallback["summary"]).strip()
        queries = [str(q).strip() for q in parsed.get("search_queries", []) if str(q).strip()]
        if not queries:
            queries = fallback["search_queries"]

        return {
            "skills": merged_skills,
            "experience_level": exp_level,
            "summary": summary,
            "search_queries": queries[:6],
            "used_ai": True,
        }
    except Exception as e:
        print(f"[STAGE 2 CV AI FALLBACK] {e}")
        return fallback
