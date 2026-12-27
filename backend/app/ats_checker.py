import json
import re
from typing import Any, Dict, List, Optional

from .llm_service import call_llm
from .models import AppSettings, CVProfile

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"(?:\+?\d[\d\s\-()]{8,16}\d)")
LINKEDIN_RE = re.compile(r"(?:linkedin\.com/in/|linkedin\.com)", re.IGNORECASE)
GITHUB_RE = re.compile(r"(?:github\.com/|gitlab\.com/|bitbucket\.org/)", re.IGNORECASE)

SECTION_PATTERNS = {
    "Summary": re.compile(r"(?im)^\s*(?:professional\s+)?(?:summary|profile|objective|about\s+me)\b"),
    "Experience": re.compile(r"(?im)^\s*(?:work\s+|professional\s+)?(?:experience|employment|work\s+history|internships?)\b"),
    "Education": re.compile(r"(?im)^\s*(?:education|academic\s+background|qualifications?)\b"),
    "Skills": re.compile(r"(?im)^\s*(?:technical\s+|core\s+|key\s+)?(?:skills|competencies|technologies|tech\s+stack)\b"),
    "Projects": re.compile(r"(?im)^\s*(?:projects?|key\s+projects?|personal\s+projects?|certifications?|achievements?)\b"),
}

ACTION_VERBS = {
    "built", "developed", "designed", "implemented", "engineered", "created",
    "led", "managed", "automated", "optimized", "improved", "reduced",
    "increased", "tested", "verified", "deployed", "integrated", "architected",
    "delivered", "launched", "analyzed", "resolved", "streamlined", "collaborated",
    "maintained", "configured", "authored", "executed", "coordinated", "mentored",
}

METRIC_RE = re.compile(
    r"(?:\b\d+(?:\.\d+)?\s*%|\$\s*\d[\d,]*(?:\.\d+)?[kKmM]?|\b(?:PKR|USD|RS\.?)\s*\d[\d,]*|\b\d+\+\s*(?:users|clients|projects|tests|bugs|hours|days|months|years|endpoints|pages|apis)|\b\d+x\b|\b\d{2,}\s*(?:test\s+cases|bugs|defects|users|customers|students|records|tickets))",
    re.IGNORECASE,
)

CLICHE_PHRASES = [
    "hardworking individual",
    "results-driven professional",
    "passionate team player",
    "think outside the box",
    "go-getter",
    "synergy",
    "dynamic self-starter",
    "detail-oriented professional",
    "leverage cutting-edge",
    "proven track record of success",
    "fast learner and team player",
    "seeking a challenging position",
]

BULLET_LINE_RE = re.compile(r"(?m)^\s*(?:[-*•▪◦‣–—]|\d+[.)])\s+\S+")


def _score_to_grade(score: int) -> str:
    if score >= 90:
        return "A+"
    if score >= 80:
        return "A"
    if score >= 70:
        return "B"
    if score >= 60:
        return "C"
    if score >= 50:
        return "D"
    return "F"


def _status_for_ratio(score: int, maximum: int) -> str:
    if maximum <= 0:
        return "fair"
    ratio = score / maximum
    if ratio >= 0.8:
        return "strong"
    if ratio >= 0.55:
        return "fair"
    return "weak"


def analyze_cv_ats_deterministic(
    raw_text: str,
    target_role: str = "",
    extracted_skills: str = "",
) -> Dict[str, Any]:
    """
    Deterministic non-LLM ATS analyzer. Always works even when LLM is disabled.
    Returns a structured 0-100 ATS score report with category breakdown, issues, and suggestions.
    """
    text = (raw_text or "").strip()
    words = re.findall(r"[A-Za-z0-9+#.-]+", text)
    word_count = len(words)
    lower_text = text.lower()

    issues: List[str] = []
    suggestions: List[str] = []

    # 1. Contact Details (max 15)
    has_email = bool(EMAIL_RE.search(text))
    has_phone = bool(PHONE_RE.search(text))
    has_linkedin = bool(LINKEDIN_RE.search(text))
    has_github = bool(GITHUB_RE.search(text))

    contact_score = 0
    if has_email:
        contact_score += 6
    else:
        issues.append("No email address detected in CV text.")
        suggestions.append("Add a professional email address at the top of your CV.")
    if has_phone:
        contact_score += 5
    else:
        issues.append("No phone number detected in CV text.")
        suggestions.append("Include a reachable phone number with country code.")
    if has_linkedin or has_github:
        contact_score += 4
    else:
        suggestions.append("Add a LinkedIn profile or GitHub/portfolio link to boost recruiter trust.")

    # 2. Standard ATS Section Headings (max 25)
    detected_sections: List[str] = []
    missing_sections: List[str] = []
    for sec_name, pattern in SECTION_PATTERNS.items():
        if pattern.search(text):
            detected_sections.append(sec_name)
        else:
            missing_sections.append(sec_name)

    sections_score = min(25, len(detected_sections) * 5)
    if missing_sections:
        issues.append(f"Missing standard ATS section heading(s): {', '.join(missing_sections)}.")
        suggestions.append(
            f"Use clear standard headings ({', '.join(missing_sections[:3])}) so ATS parsers index your CV accurately."
        )

    # 3. Formatting & Readability Risks (max 20)
    formatting_score = 20
    if word_count < 80:
        formatting_score -= 14
        issues.append("Extracted CV text is very short or unreadable (possible scanned image PDF).")
        suggestions.append("Export your CV as a text-selectable PDF or DOCX (avoid image-only/Canva flattened PDFs).")
    elif word_count < 180:
        formatting_score -= 7
        issues.append(f"CV content is brief ({word_count} words) — may lack enough detail for ATS keyword matching.")
        suggestions.append("Expand project descriptions and responsibilities to at least 250–600 words.")
    elif word_count > 1350:
        formatting_score -= 5
        issues.append(f"CV is lengthy ({word_count} words), which can dilute keyword relevance.")
        suggestions.append("Tighten your CV to 1–2 focused pages (~350–800 words).")

    bullet_matches = BULLET_LINE_RE.findall(text)
    if len(bullet_matches) < 3 and word_count >= 80:
        formatting_score -= 4
        issues.append("Little or no bullet-point structure detected.")
        suggestions.append("Format experience and projects using concise action-oriented bullet points.")

    special_chars = len(re.findall(r"[^\w\s.,;:/()\-+@#%&'\"!?•▪◦–—\n\r]", text))
    special_ratio = (special_chars / max(1, len(text)))
    if special_ratio > 0.03:
        formatting_score -= 5
        issues.append("High density of special symbols/decorative characters detected (can confuse ATS parsers).")
        suggestions.append("Remove decorative icons, tables, or unusual symbols; stick to plain text and standard bullets.")

    formatting_score = max(0, min(20, formatting_score))

    # 4. Keywords, Action Verbs & Impact Metrics (max 25)
    skills_list = [s.strip() for s in (extracted_skills or "").split(",") if s.strip()]
    lower_words = {w.lower().strip(".,;:") for w in words}
    matched_verbs = sorted(ACTION_VERBS.intersection(lower_words))
    metric_matches = METRIC_RE.findall(text)

    keyword_pts = min(10, len(skills_list) * 2)
    verb_pts = min(7, len(matched_verbs) * 2)
    metric_pts = min(8, len(metric_matches) * 3)

    # Small bonus if target role tokens appear in CV
    role_tokens = [
        tok for tok in re.findall(r"[A-Za-z0-9+#]+", (target_role or "").lower())
        if len(tok) >= 3 and tok not in ("and", "the", "for", "with", "general")
    ]
    role_hits = sum(1 for tok in role_tokens if tok in lower_text)
    if role_tokens and role_hits == 0:
        issues.append(f"Target role keywords ('{target_role}') barely appear in the CV text.")
        suggestions.append(f"Tailor your summary and skills to include keywords from '{target_role}'.")

    if len(skills_list) < 4:
        issues.append("Low technical/domain keyword density detected.")
        suggestions.append("Add a dedicated Skills section with concrete tools, frameworks, and methodologies.")
    if len(matched_verbs) < 3:
        issues.append("Few strong action verbs found in experience/project bullets.")
        suggestions.append("Start bullet points with strong action verbs (e.g., Built, Automated, Reduced, Led, Tested).")
    if len(metric_matches) < 2:
        issues.append("Missing quantifiable achievements (numbers, percentages, or measurable outcomes).")
        suggestions.append("Quantify impact in bullets (e.g., 'Automated 45+ test cases, cutting regression time by 35%').")

    keywords_score = min(15, keyword_pts + (2 if role_hits > 0 else 0) + min(3, verb_pts // 2))
    impact_score = min(10, metric_pts + min(2, verb_pts // 3))
    # Keep total across keywords + impact = 25 max
    combined_ki = min(25, keywords_score + impact_score)

    # 5. AI-Tone / Generic Fluff Risk (max 15)
    cliche_hits = [p for p in CLICHE_PHRASES if p in lower_text]
    ai_tone_score = max(3, 15 - len(cliche_hits) * 4)
    if cliche_hits:
        issues.append(f"Generic/AI-style buzzwords detected ({', '.join(cliche_hits[:3])}).")
        suggestions.append("Replace generic buzzwords with specific project outcomes and concrete tools used.")

    total_score = max(0, min(100, contact_score + sections_score + formatting_score + combined_ki + ai_tone_score))
    grade = _score_to_grade(total_score)
    passed = total_score >= 70

    if total_score >= 85:
        summary = "Strong ATS-ready CV with solid structure, clear sections, and good keyword coverage."
    elif total_score >= 70:
        summary = "Your CV passes baseline ATS checks, with a few targeted improvements that can boost interview callbacks."
    elif total_score >= 50:
        summary = "Needs ATS optimization — add missing standard sections, concrete keywords, and measurable results."
    else:
        summary = "High ATS rejection risk — improve formatting/text extractability, add standard headings, and include role keywords."

    return {
        "ats_score": total_score,
        "grade": grade,
        "passed": passed,
        "analysis_mode": "fallback",
        "word_count": word_count,
        "detected_contact": {
            "email": has_email,
            "phone": has_phone,
            "linkedin": has_linkedin,
            "github": has_github,
        },
        "detected_sections": detected_sections,
        "missing_sections": missing_sections,
        "categories": {
            "formatting": {
                "label": "Formatting & Contact",
                "score": formatting_score + contact_score,
                "max": 35,
                "status": _status_for_ratio(formatting_score + contact_score, 35),
            },
            "sections": {
                "label": "ATS Sections",
                "score": sections_score,
                "max": 25,
                "status": _status_for_ratio(sections_score, 25),
            },
            "keywords": {
                "label": "Keywords & Skills",
                "score": keywords_score,
                "max": 15,
                "status": _status_for_ratio(keywords_score, 15),
            },
            "impact_metrics": {
                "label": "Impact & Metrics",
                "score": impact_score,
                "max": 10,
                "status": _status_for_ratio(impact_score, 10),
            },
            "ai_tone_risk": {
                "label": "Human Tone (Low Fluff)",
                "score": ai_tone_score,
                "max": 15,
                "status": _status_for_ratio(ai_tone_score, 15),
            },
        },
        "issues": issues[:8],
        "suggestions": suggestions[:8],
        "missing_role_keywords": [],
        "ai_tone_note": (
            f"Detected generic phrases: {', '.join(cliche_hits[:3])}."
            if cliche_hits
            else "Tone looks natural with low cliché/AI-fluff density."
        ),
        "summary": summary,
    }


def _pick_ready_llm(
    user_cfg: Optional[AppSettings],
    admin_cfg: Optional[AppSettings],
) -> Optional[Dict[str, str]]:
    for cfg in (user_cfg, admin_cfg):
        if not cfg:
            continue
        if not bool(getattr(cfg, "ai_enabled", False)):
            continue
        provider = (getattr(cfg, "ai_provider", "") or "").strip().lower()
        api_key = (getattr(cfg, "ai_api_key", "") or "").strip()
        model = (getattr(cfg, "ai_model", "") or "").strip() or "auto"
        if provider == "ollama" or api_key:
            return {"provider": provider or "groq", "api_key": api_key, "model": model}
    return None


def _parse_json_obj(raw: str) -> Optional[Dict[str, Any]]:
    text = (raw or "").strip()
    if not text:
        return None
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if match:
            try:
                parsed = json.loads(match.group(0))
                return parsed if isinstance(parsed, dict) else None
            except Exception:
                return None
    return None


async def run_ats_check(
    cv: CVProfile,
    user_cfg: Optional[AppSettings] = None,
    admin_cfg: Optional[AppSettings] = None,
) -> Dict[str, Any]:
    """
    Run deterministic ATS check first, then enhance with LLM analysis if user's or Admin's LLM is active.
    """
    report = analyze_cv_ats_deterministic(
        raw_text=cv.raw_text or "",
        target_role=cv.target_role or "",
        extracted_skills=cv.extracted_skills or "",
    )
    report["cv_id"] = cv.id
    report["cv_name"] = cv.name
    report["filename"] = cv.filename
    report["target_role"] = cv.target_role

    llm_creds = _pick_ready_llm(user_cfg, admin_cfg)
    if not llm_creds or not (cv.raw_text or "").strip():
        return report

    cv_snippet = (cv.raw_text or "")[:3800]
    prompt = f"""Analyze this resume for ATS compatibility, role keyword gaps, and robotic/AI-fluff risk.
Target Role: {cv.target_role or 'General'}
Baseline Deterministic Score: {report['ats_score']}/100
Detected Sections: {', '.join(report['detected_sections']) or 'None'}
Missing Sections: {', '.join(report['missing_sections']) or 'None'}

CV Text:
{cv_snippet}

Return ONLY valid JSON with this exact schema:
{{
  "score_adjustment": <integer between -10 and 10>,
  "ai_tone_note": "<1 concise sentence on robotic/AI-fluff risk or natural phrasing>",
  "missing_role_keywords": ["keyword1", "keyword2", "keyword3"],
  "extra_issues": ["short issue 1", "short issue 2"],
  "extra_suggestions": ["concrete rewrite tip 1", "concrete rewrite tip 2", "concrete rewrite tip 3"],
  "summary": "<1-2 crisp sentences summarizing ATS readiness>"
}}"""

    try:
        raw_reply = await call_llm(
            provider=llm_creds["provider"],
            api_key=llm_creds["api_key"],
            model=llm_creds["model"],
            prompt=prompt,
            system_instruction="You are a strict, practical ATS resume reviewer. Return concise, actionable JSON only.",
            json_mode=True,
        )
        llm_data = _parse_json_obj(raw_reply)
        if not llm_data:
            return report

        adj = 0
        try:
            adj = max(-10, min(10, int(llm_data.get("score_adjustment", 0))))
        except Exception:
            adj = 0

        final_score = max(0, min(100, int(report["ats_score"]) + adj))
        report["ats_score"] = final_score
        report["grade"] = _score_to_grade(final_score)
        report["passed"] = final_score >= 70
        report["analysis_mode"] = "llm"

        if isinstance(llm_data.get("ai_tone_note"), str) and llm_data["ai_tone_note"].strip():
            report["ai_tone_note"] = llm_data["ai_tone_note"].strip()[:240]

        if isinstance(llm_data.get("missing_role_keywords"), list):
            report["missing_role_keywords"] = [
                str(k).strip() for k in llm_data["missing_role_keywords"] if str(k).strip()
            ][:8]

        existing_issues_low = {i.lower() for i in report["issues"]}
        if isinstance(llm_data.get("extra_issues"), list):
            for item in llm_data["extra_issues"][:3]:
                s = str(item).strip()
                if s and s.lower() not in existing_issues_low:
                    report["issues"].append(s)
                    existing_issues_low.add(s.lower())

        existing_sugg_low = {s.lower() for s in report["suggestions"]}
        if isinstance(llm_data.get("extra_suggestions"), list):
            for item in llm_data["extra_suggestions"][:4]:
                s = str(item).strip()
                if s and s.lower() not in existing_sugg_low:
                    report["suggestions"].insert(0, s)
                    existing_sugg_low.add(s.lower())

        report["issues"] = report["issues"][:8]
        report["suggestions"] = report["suggestions"][:8]

        if isinstance(llm_data.get("summary"), str) and llm_data["summary"].strip():
            report["summary"] = llm_data["summary"].strip()[:320]
    except Exception as exc:
        print(f"[ATS CHECK WARNING] LLM enhancement failed, using deterministic fallback: {exc}")

    return report
