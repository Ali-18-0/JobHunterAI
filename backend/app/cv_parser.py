import json
import os
import re
from typing import Any, Dict, List, Optional
import fitz  # PyMuPDF
from docx import Document

from .llm_service import call_llm

SKILL_CATEGORIES: Dict[str, List[str]] = {
    "Programming Languages": [
        "python", "java", "javascript", "typescript", "c++", "c#", "c", "go",
        "golang", "rust", "php", "ruby", "kotlin", "swift", "dart", "r", "matlab", "sql",
    ],
    "Frameworks & Libraries": [
        "react", "next.js", "nextjs", "vue", "angular", "react native", "flutter",
        "node.js", "nodejs", "express", "nestjs", "fastapi", "django", "flask",
        "spring boot", "laravel", ".net", "asp.net", "tailwind", "bootstrap",
        "redux", "pandas", "numpy", "scikit-learn", "tensorflow", "pytorch",
    ],
    "Databases": [
        "postgresql", "postgres", "mysql", "sqlite", "mongodb", "redis",
        "firebase", "supabase", "oracle", "dynamodb", "mssql", "prisma", "sqlalchemy",
    ],
    "Cloud & DevOps": [
        "aws", "azure", "gcp", "google cloud", "docker", "kubernetes", "ci/cd",
        "github actions", "jenkins", "linux", "nginx", "terraform", "render", "vercel", "heroku",
    ],
    "Testing & QA": [
        "playwright", "selenium", "cypress", "postman", "api testing", "manual testing",
        "automation testing", "sqa", "quality assurance", "pytest", "jest", "jmeter",
        "unit testing", "regression testing", "bug tracking",
    ],
    "Tools & Platforms": [
        "git", "github", "gitlab", "jira", "figma", "vs code", "power bi",
        "tableau", "excel", "slack", "trello", "notion", "swagger", "rest api", "graphql",
    ],
    "AI & Data": [
        "machine learning", "deep learning", "artificial intelligence", "nlp",
        "llm", "langchain", "openai", "data analysis", "data science", "computer vision",
    ],
}

COMMON_SKILLS = sorted({s for vals in SKILL_CATEGORIES.values() for s in vals})

SPOKEN_LANGUAGES = [
    "english", "urdu", "hindi", "arabic", "punjabi", "pashto", "sindhi",
    "french", "german", "spanish", "mandarin", "chinese", "turkish",
]

EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s\-.]?)?(?:\(?\d{2,4}\)?[\s\-.]?)\d{3,4}[\s\-.]?\d{3,4}")
LINKEDIN_RE = re.compile(r"(?:https?://)?(?:www\.)?linkedin\.com/in/[A-Za-z0-9_\-/%]+", re.IGNORECASE)
GITHUB_RE = re.compile(r"(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9_\-]+", re.IGNORECASE)
URL_RE = re.compile(r"https?://[A-Za-z0-9._~:/?#\[\]@!$&'()*+,;=%\-]+", re.IGNORECASE)

UPPER_ACRONYMS = {
    "sql", "css", "html", "aws", "gcp", "sqa", "nlp", "llm", "api", "php", "ci/cd", "c#", "c++", "c", "r",
}


def _format_skill_name(skill: str) -> str:
    s = (skill or "").strip()
    if not s:
        return ""
    low = s.lower()
    if low in UPPER_ACRONYMS:
        return low.upper()
    if low == "node.js" or low == "nodejs":
        return "Node.js"
    if low == "next.js" or low == "nextjs":
        return "Next.js"
    if low == "fastapi":
        return "FastAPI"
    if low == "postgresql" or low == "postgres":
        return "PostgreSQL"
    if low == "mysql":
        return "MySQL"
    if low == "mongodb":
        return "MongoDB"
    if low == "javascript":
        return "JavaScript"
    if low == "typescript":
        return "TypeScript"
    if low == "github":
        return "GitHub"
    if low == "gitlab":
        return "GitLab"
    if low == "rest api":
        return "REST API"
    if low == "graphql":
        return "GraphQL"
    if low == "power bi":
        return "Power BI"
    if low == "vs code":
        return "VS Code"
    return s.title() if s.islower() else s


def _score_to_label(score: int) -> str:
    if score >= 88:
        return "Excellent"
    if score >= 76:
        return "Very Good"
    if score >= 60:
        return "Good"
    return "Needs Work"


def _smart_truncate(text: str, max_len: int = 34) -> str:
    s = re.sub(r"\s+", " ", str(text or "")).strip(" |-–,:;•")
    if not s:
        return ""
    if len(s) <= max_len:
        # Remove dangling unmatched opening/closing parenthesis
        if s.endswith("("):
            s = s[:-1].strip()
        if s.endswith(")") and "(" not in s:
            s = s[:-1].strip()
        return s
    cut = s[:max_len].rsplit(" ", 1)[0].strip(" |-–,:;(")
    if not cut or len(cut) < max_len // 2:
        cut = s[:max_len].strip(" |-–,:;(")
    return f"{cut}…"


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
    elif ext == ".txt":
        with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
            text_chunks.append(f.read())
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
            found.append(_format_skill_name(skill))
    return sorted(list(dict.fromkeys(found)))


def _extract_section_lines(raw_text: str, heading_keywords: List[str], max_lines: int = 16) -> List[str]:
    """Extract lines beneath a matching section heading until the next major heading."""
    if not raw_text:
        return []
    all_section_markers = (
        "summary", "profile", "objective", "about", "skills", "technical skills",
        "experience", "work experience", "employment", "internship", "projects",
        "academic projects", "personal projects", "education", "qualifications",
        "certifications", "certificates", "licenses", "achievements", "awards",
        "languages", "tools", "interests", "references", "contact",
    )
    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
    capture = False
    collected: List[str] = []
    for ln in lines:
        clean_hdr = re.sub(r"[:\-•|*#_]+", " ", ln).strip().lower()
        is_short_hdr = len(clean_hdr) <= 42 and len(clean_hdr.split()) <= 5
        if is_short_hdr and any(clean_hdr == kw or clean_hdr.startswith(kw + " ") for kw in heading_keywords):
            capture = True
            continue
        if capture:
            if is_short_hdr and any(clean_hdr == m or clean_hdr.startswith(m + " ") for m in all_section_markers):
                if not any(clean_hdr == kw or clean_hdr.startswith(kw + " ") for kw in heading_keywords):
                    break
            collected.append(ln)
            if len(collected) >= max_lines:
                break
    return collected


def _extract_contact_links(raw_text: str) -> Dict[str, str]:
    text = raw_text or ""
    email_m = EMAIL_RE.search(text)
    phone_m = PHONE_RE.search(text)
    li_m = LINKEDIN_RE.search(text)
    gh_m = GITHUB_RE.search(text)

    portfolio = ""
    for u in URL_RE.findall(text):
        low = u.lower()
        if "linkedin.com" not in low and "github.com" not in low and "mailto:" not in low:
            portfolio = u.rstrip(".,);")
            break

    location = ""
    for city in (
        "Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad", "Multan",
        "Peshawar", "Quetta", "Hyderabad", "Sialkot", "Gujranwala", "Dubai",
        "London", "Remote", "Pakistan", "USA", "UK", "Canada",
    ):
        if re.search(r"\b" + re.escape(city) + r"\b", text, re.IGNORECASE):
            location = city if city in ("Remote", "Pakistan", "USA", "UK", "Canada") else f"{city}, Pakistan" if city not in ("Dubai", "London") else city
            break

    def _norm_url(val: str) -> str:
        if not val:
            return ""
        v = val.strip().rstrip(".,);")
        if not v.lower().startswith(("http://", "https://")):
            return f"https://{v}"
        return v

    return {
        "email": email_m.group(0) if email_m else "",
        "phone": phone_m.group(0).strip() if phone_m else "",
        "linkedin": _norm_url(li_m.group(0)) if li_m else "",
        "github": _norm_url(gh_m.group(0)) if gh_m else "",
        "portfolio": portfolio,
        "location": location,
    }


def _group_skills_by_category(skills: List[str], raw_text: str) -> Dict[str, List[str]]:
    lower_text = (raw_text or "").lower()
    grouped: Dict[str, List[str]] = {}
    matched_norm = set()

    for cat, kws in SKILL_CATEGORIES.items():
        bucket = []
        for kw in kws:
            pattern = r"(?<![a-z0-9])" + re.escape(kw) + r"(?![a-z0-9])"
            if re.search(pattern, lower_text):
                fmt = _format_skill_name(kw)
                if fmt not in bucket:
                    bucket.append(fmt)
                matched_norm.add(fmt.lower())
        if bucket:
            grouped[cat] = bucket

    extra = [s for s in skills if s.strip() and s.strip().lower() not in matched_norm]
    if extra:
        grouped["Other Technical & Domain Skills"] = extra[:15]
    return grouped


def build_deterministic_structured_profile(
    raw_text: str,
    target_role: str = "",
    cv_name: str = "",
    existing_skills: Optional[List[str]] = None,
    existing_summary: str = "",
    existing_exp_level: str = "",
) -> Dict[str, Any]:
    """Deterministic A-Z CV parser used when LLM is OFF, times out, or omits fields."""
    text = (raw_text or "").strip()
    lower = text.lower()
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]

    # Candidate name heuristic from top line
    candidate_name = ""
    if lines:
        first_line = re.sub(r"[^A-Za-z\s.\-]", "", lines[0]).strip()
        if 2 <= len(first_line) <= 44 and len(first_line.split()) <= 4 and "@" not in lines[0]:
            candidate_name = first_line
    if not candidate_name:
        candidate_name = (cv_name or "Candidate Profile").strip()

    skills = list(dict.fromkeys([_format_skill_name(s) for s in (existing_skills or []) if str(s).strip()] + extract_skills(text)))
    skills_by_cat = _group_skills_by_category(skills, text)
    contact_links = _extract_contact_links(text)

    if existing_exp_level:
        exp_level = existing_exp_level
    elif any(k in lower for k in ["senior", "lead", "principal", "5+ years", "6+ years", "7+ years"]):
        exp_level = "Senior (5+ Years)"
    elif any(k in lower for k in ["3 years", "4 years", "mid-level", "mid level"]):
        exp_level = "Mid-Level (3-4 Years)"
    elif any(k in lower for k in ["1 year", "2 years", "junior"]):
        exp_level = "Junior (1-2 Years)"
    elif any(k in lower for k in ["intern", "student", "semester", "undergraduate", "fresher", "fresh graduate", "bs ", "bscs"]):
        exp_level = "Fresher / Intern"
    else:
        exp_level = "Entry-Level / General"

    role_clean = (target_role or "Software / Technical Role").strip()
    headline = f"{role_clean} — {exp_level}"

    # Extract section blocks
    exp_lines = _extract_section_lines(text, ["experience", "work experience", "employment", "internships", "internship"], max_lines=14)
    proj_lines = _extract_section_lines(text, ["projects", "academic projects", "personal projects", "key projects"], max_lines=14)
    edu_lines = _extract_section_lines(text, ["education", "academic background", "qualifications"], max_lines=10)
    cert_lines = _extract_section_lines(text, ["certifications", "certificates", "licenses", "courses", "achievements"], max_lines=10)
    sum_lines = _extract_section_lines(text, ["summary", "profile", "objective", "about me", "professional summary"], max_lines=6)

    experience_items: List[Dict[str, Any]] = []
    if exp_lines:
        cur_item: Optional[Dict[str, Any]] = None
        for ln in exp_lines:
            is_bullet = ln.startswith(("-", "•", "*", "▪", "–"))
            if not is_bullet and len(ln) <= 95:
                if cur_item:
                    experience_items.append(cur_item)
                date_m = re.search(r"((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)?\.?\s*\d{4}\s*[\-–to]+\s*(?:Present|Current|\d{4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\.?\s*\d{4}))", ln, re.IGNORECASE)
                dur = date_m.group(1).strip() if date_m else ""
                clean_title = ln.replace(dur, "").strip(" |-–,")
                parts = [p.strip() for p in re.split(r"\s+at\s+|\s*[|–\-]\s*", clean_title, maxsplit=1) if p.strip()]
                cur_item = {
                    "role": parts[0] if parts else clean_title,
                    "company": parts[1] if len(parts) > 1 else "",
                    "duration": dur,
                    "highlights": [],
                }
            else:
                clean_b = ln.lstrip("-•*▪– ").strip()
                if not cur_item:
                    cur_item = {"role": "Experience Highlight", "company": "", "duration": "", "highlights": []}
                if clean_b and len(cur_item["highlights"]) < 4:
                    cur_item["highlights"].append(clean_b)
        if cur_item:
            experience_items.append(cur_item)
        experience_items = experience_items[:5]

    projects: List[Dict[str, Any]] = []
    if proj_lines:
        cur_p: Optional[Dict[str, Any]] = None
        for ln in proj_lines:
            is_bullet = ln.startswith(("-", "•", "*", "▪", "–"))
            if not is_bullet and len(ln) <= 85:
                if cur_p:
                    projects.append(cur_p)
                matched_tech = [s for s in skills if s.lower() in ln.lower()][:5]
                cur_p = {"name": ln.strip(" |-–:"), "tech": matched_tech, "description": ""}
            else:
                clean_d = ln.lstrip("-•*▪– ").strip()
                if not cur_p:
                    cur_p = {"name": "Highlighted Project", "tech": [], "description": ""}
                cur_p["description"] = (cur_p["description"] + " " + clean_d).strip()[:240]
                for s in skills:
                    if s.lower() in clean_d.lower() and s not in cur_p["tech"] and len(cur_p["tech"]) < 5:
                        cur_p["tech"].append(s)
        if cur_p:
            projects.append(cur_p)
        projects = projects[:5]

    education: List[Dict[str, Any]] = []
    if edu_lines:
        for ln in edu_lines[:6]:
            yr_m = re.search(r"\b(19|20)\d{2}(?:\s*[\-–]\s*(?:Present|(19|20)\d{2}))?\b", ln)
            yr = yr_m.group(0) if yr_m else ""
            clean_e = ln.replace(yr, "").strip(" |-–,•")
            if not clean_e or len(clean_e) < 4:
                continue
            # Merge dangling continuation fragments like "Semester)" or "CGPA 3.4" into previous entry
            if education and (
                clean_e.endswith(")") and "(" not in clean_e
                or clean_e.lower().startswith(("semester", "cgpa", "gpa", "grade", "major"))
            ):
                prev = education[-1]
                prev["institution"] = (f"{prev['institution']} • {clean_e}" if prev["institution"] else clean_e).strip(" •")
                if yr and not prev["year"]:
                    prev["year"] = yr
                continue
            if len(education) < 4:
                education.append({"degree": clean_e[:120], "institution": "", "year": yr})
    else:
        deg_m = re.search(r"\b(BS|B\.S\.|BSc|BE|B\.E\.|B\.Tech|MS|M\.S\.|MBA|Bachelor|Master)[^\n]{0,80}", text, re.IGNORECASE)
        if deg_m:
            education.append({"degree": deg_m.group(0).strip(), "institution": "", "year": ""})

    certifications: List[Dict[str, Any]] = []
    for ln in cert_lines[:6]:
        clean_c = ln.lstrip("-•*▪– ").strip()
        if clean_c:
            yr_m = re.search(r"\b(20\d{2})\b", clean_c)
            certifications.append({
                "name": clean_c[:120],
                "issuer": "",
                "year": yr_m.group(1) if yr_m else "",
            })

    tools = list(dict.fromkeys(
        skills_by_cat.get("Tools & Platforms", [])
        + skills_by_cat.get("Cloud & DevOps", [])
        + skills_by_cat.get("Testing & QA", [])
    ))[:15]

    languages = [
        lang.title()
        for lang in SPOKEN_LANGUAGES
        if re.search(r"(?<![a-z])" + re.escape(lang) + r"(?![a-z])", lower)
    ]

    summary = (existing_summary or "").strip()
    if not summary and sum_lines:
        summary = " ".join(sum_lines)[:420]
    if not summary:
        summary = (
            f"Candidate profile targeting {role_clean} ({exp_level}). "
            f"Detected skills include {', '.join(skills[:8])}."
            if skills
            else f"Candidate profile targeting {role_clean} ({exp_level})."
        )

    # Deterministic scoring (0–100)
    skills_score = min(98, 45 + len(skills) * 4) if skills else 35
    exp_score = (
        90 if len(experience_items) >= 2
        else 78 if len(experience_items) == 1
        else 64 if ("intern" in exp_level.lower() or "fresher" in exp_level.lower()) and projects
        else 52
    )
    domain_score = min(95, 50 + len(projects) * 11 + (10 if len(skills_by_cat) >= 3 else 0) + (8 if certifications else 0))
    edu_score = 86 if education else 55
    contact_hits = sum(1 for k in ("email", "phone", "linkedin", "github") if contact_links.get(k))
    cert_tools_score = min(94, 52 + len(certifications) * 10 + min(24, len(tools) * 4))

    ats_score = int(round(skills_score * 0.35 + exp_score * 0.25 + domain_score * 0.20 + edu_score * 0.10 + min(100, 50 + contact_hits * 12) * 0.10))
    ats_score = max(35, min(98, ats_score))

    if ats_score >= 85:
        ats_label = "EXCELLENT MATCH"
    elif ats_score >= 72:
        ats_label = "STRONG PROFILE"
    elif ats_score >= 58:
        ats_label = "GOOD PROFILE"
    else:
        ats_label = "NEEDS WORK"

    detailed_breakdown = [
        {
            "category": "Skills",
            "what_found": "Programming languages, frameworks, databases & technical stack detected in CV.",
            "tags": skills[:4] if skills else ["Not found in CV"],
            "extra_count": max(0, len(skills) - 4),
            "score": skills_score,
            "label": _score_to_label(skills_score),
        },
        {
            "category": "Experience",
            "what_found": (
                f"{len(experience_items)} experience entry(ies) detected ({exp_level})."
                if experience_items
                else f"No dedicated experience block parsed ({exp_level})."
            ),
            "tags": [_smart_truncate(e["role"], 30) for e in experience_items[:3]] if experience_items else [exp_level],
            "extra_count": max(0, len(experience_items) - 3),
            "score": exp_score,
            "label": _score_to_label(exp_score),
        },
        {
            "category": "Domain & Projects",
            "what_found": (
                f"{len(projects)} project(s) & {len(skills_by_cat)} skill cluster(s) aligned to {role_clean}."
                if projects
                else f"Domain alignment evaluated for {role_clean}."
            ),
            "tags": [_smart_truncate(p["name"], 30) for p in projects[:3]] if projects else list(skills_by_cat.keys())[:3] or ["General"],
            "extra_count": max(0, len(projects) - 3),
            "score": domain_score,
            "label": _score_to_label(domain_score),
        },
        {
            "category": "Education",
            "what_found": "Academic degree, institution, and foundational background.",
            "tags": [_smart_truncate(e["degree"], 36) for e in education[:2]] if education else ["Not found in CV"],
            "extra_count": max(0, len(education) - 2),
            "score": edu_score,
            "label": _score_to_label(edu_score),
        },
        {
            "category": "Certifications & Tools",
            "what_found": "Certifications, developer tools, cloud platforms & QA tooling.",
            "tags": (
                [_smart_truncate(c["name"], 32) for c in certifications[:2]] + tools[:2]
                if (certifications or tools)
                else ["Not found in CV"]
            ),
            "extra_count": max(0, (len(certifications) + len(tools)) - 4),
            "score": cert_tools_score,
            "label": _score_to_label(cert_tools_score),
        },
    ]

    # Strengths ("Why This CV Stands Out")
    strengths: List[str] = []
    if skills:
        strengths.append(f"Strong technical coverage across {len(skills)} verified skills ({', '.join(skills[:4])}).")
    if experience_items:
        strengths.append(f"Clear hands-on track record with {len(experience_items)} structured role/experience entry(ies).")
    if projects:
        strengths.append(f"Demonstrates applied delivery via {len(projects)} project highlight(s).")
    if contact_links.get("github") or contact_links.get("linkedin"):
        links_present = [k.title() for k in ("linkedin", "github", "portfolio") if contact_links.get(k)]
        strengths.append(f"Includes verifiable professional links ({', '.join(links_present)}).")
    if education:
        strengths.append(f"Solid academic foundation ({education[0]['degree'][:55]}).")
    if not strengths:
        strengths.append("Clean readable CV text ready for ATS keyword enrichment.")

    # Skill coverage horizontal bars (top 8–10 skills)
    skill_coverage: List[Dict[str, Any]] = []
    for idx, sk in enumerate(skills[:10]):
        freq = len(re.findall(r"(?<![a-z0-9])" + re.escape(sk.lower()) + r"(?![a-z0-9])", lower))
        pct = min(100, 74 + min(26, freq * 7) - (idx if idx > 4 else 0))
        skill_coverage.append({"name": sk, "score": max(60, min(100, pct))})

    # Gaps / Missing Keywords
    gaps: List[str] = []
    if not contact_links.get("linkedin"):
        gaps.append("Add your LinkedIn profile URL for recruiter verification.")
    if not contact_links.get("github") and any(k in role_clean.lower() for k in ("soft", "dev", "eng", "qa", "data", "ai", "it")):
        gaps.append("Include a GitHub or portfolio link showcasing live projects.")
    if not re.search(r"\b\d+%|\$\d+|\b\d+\+\s*(?:users|projects|apis|tests|hours|clients)", text, re.IGNORECASE):
        gaps.append("Add quantified metrics (e.g., % speed-up, users served, test coverage) to bullet points.")
    if not certifications:
        gaps.append("List relevant certifications or courses if applicable.")
    if len(skills) < 6:
        gaps.append(f"Expand core technical keywords tailored to {role_clean}.")

    recommendation = (
        f"{candidate_name} shows a {ats_score}% ATS readiness score for {role_clean}. "
        + (
            "Profile is well-structured for automated job matching and Ease Apply."
            if ats_score >= 75
            else "Consider addressing the improvement tips on the right and clicking Re-Analyze for even stronger matches."
        )
    )

    return {
        "headline": headline,
        "candidate_name": candidate_name,
        "summary": summary,
        "contact_links": contact_links,
        "skills_by_category": skills_by_cat,
        "score_breakdown": {
            "skills": skills_score,
            "experience": exp_score,
            "domain_projects": domain_score,
        },
        "detailed_breakdown": detailed_breakdown,
        "experience_items": experience_items,
        "projects": projects,
        "education": education,
        "certifications": certifications,
        "tools": tools,
        "languages": languages,
        "strengths": strengths[:5],
        "skill_coverage": skill_coverage,
        "gaps_missing_keywords": gaps[:6],
        "ats_score": ats_score,
        "ats_label": ats_label,
        "recommendation": recommendation,
        "used_ai": False,
    }


def _fallback_cv_analysis(raw_text: str, target_role: str) -> Dict[str, Any]:
    skills = extract_skills(raw_text)
    structured = build_deterministic_structured_profile(
        raw_text=raw_text,
        target_role=target_role,
        existing_skills=skills,
    )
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

    return {
        "skills": skills,
        "experience_level": exp_level,
        "summary": structured["summary"],
        "search_queries": list(dict.fromkeys(queries)),
        "structured_profile": structured,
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


def _clamp_int(val: Any, default: int) -> int:
    try:
        return max(0, min(100, int(round(float(val)))))
    except Exception:
        return default


def _merge_structured_profile(llm_data: Dict[str, Any], fb: Dict[str, Any]) -> Dict[str, Any]:
    """Safely merge LLM structured JSON with deterministic fallback so no field is ever missing or malformed."""
    out = dict(fb)

    if isinstance(llm_data.get("headline"), str) and llm_data["headline"].strip():
        out["headline"] = llm_data["headline"].strip()[:160]
    if isinstance(llm_data.get("candidate_name"), str) and llm_data["candidate_name"].strip():
        out["candidate_name"] = llm_data["candidate_name"].strip()[:80]
    if isinstance(llm_data.get("summary"), str) and llm_data["summary"].strip():
        out["summary"] = llm_data["summary"].strip()[:600]
    if isinstance(llm_data.get("recommendation"), str) and llm_data["recommendation"].strip():
        out["recommendation"] = llm_data["recommendation"].strip()[:360]

    # Contact links: prefer non-empty LLM values, keep regex fallback where LLM omitted
    if isinstance(llm_data.get("contact_links"), dict):
        merged_contacts = dict(fb.get("contact_links") or {})
        for k in ("email", "phone", "linkedin", "github", "portfolio", "location"):
            v = str(llm_data["contact_links"].get(k) or "").strip()
            if v and v.lower() not in ("not found", "n/a", "none", "null"):
                merged_contacts[k] = v
        out["contact_links"] = merged_contacts

    # Skills by category
    if isinstance(llm_data.get("skills_by_category"), dict):
        clean_cats: Dict[str, List[str]] = {}
        for k, vals in llm_data["skills_by_category"].items():
            if isinstance(vals, list):
                cleaned = [str(v).strip() for v in vals if str(v).strip()]
                if cleaned:
                    clean_cats[str(k).strip()] = cleaned[:18]
        if clean_cats:
            out["skills_by_category"] = clean_cats

    # Score breakdown
    if isinstance(llm_data.get("score_breakdown"), dict):
        sb = llm_data["score_breakdown"]
        fb_sb = fb.get("score_breakdown") or {}
        out["score_breakdown"] = {
            "skills": _clamp_int(sb.get("skills"), fb_sb.get("skills", 75)),
            "experience": _clamp_int(sb.get("experience"), fb_sb.get("experience", 70)),
            "domain_projects": _clamp_int(
                sb.get("domain_projects", sb.get("domain")),
                fb_sb.get("domain_projects", 72),
            ),
        }

    # Detailed breakdown table rows
    if isinstance(llm_data.get("detailed_breakdown"), list) and llm_data["detailed_breakdown"]:
        rows = []
        for item in llm_data["detailed_breakdown"][:6]:
            if not isinstance(item, dict):
                continue
            cat = str(item.get("category") or "").strip()
            if not cat:
                continue
            sc = _clamp_int(item.get("score"), 75)
            tags = [str(t).strip() for t in (item.get("tags") or []) if str(t).strip()][:5]
            rows.append({
                "category": cat,
                "what_found": str(item.get("what_found") or "Evaluated from CV content.").strip()[:180],
                "tags": tags or ["Not found in CV"],
                "extra_count": max(0, int(item.get("extra_count") or 0)) if str(item.get("extra_count", "")).isdigit() else 0,
                "score": sc,
                "label": str(item.get("label") or _score_to_label(sc)).strip(),
            })
        if rows:
            out["detailed_breakdown"] = rows

    # Experience items
    if isinstance(llm_data.get("experience_items"), list) and llm_data["experience_items"]:
        exps = []
        for it in llm_data["experience_items"][:6]:
            if isinstance(it, dict) and (it.get("role") or it.get("company")):
                exps.append({
                    "role": str(it.get("role") or "Role").strip()[:100],
                    "company": str(it.get("company") or "").strip()[:100],
                    "duration": str(it.get("duration") or "").strip()[:60],
                    "highlights": [str(h).strip() for h in (it.get("highlights") or []) if str(h).strip()][:5],
                })
        if exps:
            out["experience_items"] = exps

    # Projects
    if isinstance(llm_data.get("projects"), list) and llm_data["projects"]:
        projs = []
        for it in llm_data["projects"][:6]:
            if isinstance(it, dict) and it.get("name"):
                projs.append({
                    "name": str(it.get("name") or "").strip()[:100],
                    "tech": [str(t).strip() for t in (it.get("tech") or []) if str(t).strip()][:6],
                    "description": str(it.get("description") or "").strip()[:260],
                })
        if projs:
            out["projects"] = projs

    # Education
    if isinstance(llm_data.get("education"), list) and llm_data["education"]:
        edus = []
        for it in llm_data["education"][:4]:
            if isinstance(it, dict) and (it.get("degree") or it.get("institution")):
                edus.append({
                    "degree": str(it.get("degree") or "").strip()[:120],
                    "institution": str(it.get("institution") or "").strip()[:120],
                    "year": str(it.get("year") or "").strip()[:40],
                })
            elif isinstance(it, str) and it.strip():
                edus.append({"degree": it.strip()[:120], "institution": "", "year": ""})
        if edus:
            out["education"] = edus

    # Certifications
    if isinstance(llm_data.get("certifications"), list) and llm_data["certifications"]:
        certs = []
        for it in llm_data["certifications"][:8]:
            if isinstance(it, dict) and it.get("name"):
                certs.append({
                    "name": str(it.get("name") or "").strip()[:120],
                    "issuer": str(it.get("issuer") or "").strip()[:100],
                    "year": str(it.get("year") or "").strip()[:30],
                })
            elif isinstance(it, str) and it.strip():
                certs.append({"name": it.strip()[:120], "issuer": "", "year": ""})
        if certs:
            out["certifications"] = certs

    # Tools & Languages
    if isinstance(llm_data.get("tools"), list):
        tl = [str(t).strip() for t in llm_data["tools"] if str(t).strip()][:18]
        if tl:
            out["tools"] = tl
    if isinstance(llm_data.get("languages"), list):
        lg = [str(l).strip() for l in llm_data["languages"] if str(l).strip()][:8]
        if lg:
            out["languages"] = lg

    # Strengths & Gaps
    if isinstance(llm_data.get("strengths"), list):
        st = [str(s).strip() for s in llm_data["strengths"] if str(s).strip()][:6]
        if st:
            out["strengths"] = st
    if isinstance(llm_data.get("gaps_missing_keywords"), list):
        gp = [str(g).strip() for g in llm_data["gaps_missing_keywords"] if str(g).strip()][:8]
        if gp:
            out["gaps_missing_keywords"] = gp

    # Skill coverage bars
    if isinstance(llm_data.get("skill_coverage"), list):
        sc_list = []
        for it in llm_data["skill_coverage"][:10]:
            if isinstance(it, dict) and it.get("name"):
                sc_list.append({
                    "name": str(it["name"]).strip()[:36],
                    "score": _clamp_int(it.get("score"), 80),
                })
        if sc_list:
            out["skill_coverage"] = sc_list

    # Overall ATS score
    if llm_data.get("ats_score") is not None:
        ats_val = _clamp_int(llm_data.get("ats_score"), out["ats_score"])
        out["ats_score"] = ats_val
        out["ats_label"] = (
            "EXCELLENT MATCH" if ats_val >= 85
            else "STRONG PROFILE" if ats_val >= 72
            else "GOOD PROFILE" if ats_val >= 58
            else "NEEDS WORK"
        )

    out["used_ai"] = True
    return out


def get_or_build_structured_profile(cv_obj: Any) -> Dict[str, Any]:
    """Return parsed structured_analysis JSON for a CVProfile, or compute deterministic fallback on the fly."""
    raw_json = getattr(cv_obj, "structured_analysis", None) or ""
    if raw_json.strip():
        try:
            loaded = json.loads(raw_json)
            if isinstance(loaded, dict) and loaded.get("detailed_breakdown"):
                return loaded
        except Exception:
            pass

    existing_skills = [s.strip() for s in (getattr(cv_obj, "extracted_skills", "") or "").split(",") if s.strip()]
    return build_deterministic_structured_profile(
        raw_text=getattr(cv_obj, "raw_text", "") or "",
        target_role=getattr(cv_obj, "target_role", "") or "",
        cv_name=getattr(cv_obj, "name", "") or "",
        existing_skills=existing_skills,
        existing_summary=getattr(cv_obj, "ai_summary", "") or "",
        existing_exp_level=getattr(cv_obj, "experience_level", "") or "",
    )


async def analyze_cv_with_ai(
    raw_text: str,
    target_role: str,
    ai_enabled: bool = False,
    ai_provider: str = "groq",
    ai_api_key: str = "",
    ai_model: str = "auto",
) -> Dict[str, Any]:
    """
    Stage 2: Deep A-Z Semantic CV Analyzer & Smart Search Query Generator.
    Uses LLM when enabled; automatically falls back deterministically if AI is off, fails, or omits fields.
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
        "Analyze the candidate's resume accurately WITHOUT inventing fake experience, companies, degrees, or links. "
        "If an item is absent from the resume, leave it as an empty string or empty array. "
        "Return ONLY valid JSON with these exact keys:\n"
        '- "skills": array of 8-22 clean technical & domain skills\n'
        '- "experience_level": string (e.g. "Fresher / Intern", "Junior (1-2 Years)", "Mid-Level", "Senior")\n'
        '- "headline": concise professional headline (e.g. "Senior Backend Engineer — 5 yrs")\n'
        '- "candidate_name": candidate full name from CV (or empty string)\n'
        '- "summary": 2 concise sentences summarizing strengths, background, and best-fit roles\n'
        '- "search_queries": array of 4-5 high-yield job search titles tailored to this candidate\n'
        '- "contact_links": {"email":"", "phone":"", "linkedin":"", "github":"", "portfolio":"", "location":""}\n'
        '- "skills_by_category": {"Programming Languages":[], "Frameworks & Libraries":[], "Databases":[], "Cloud & DevOps":[], "Testing & QA":[], "Tools & Platforms":[]}\n'
        '- "score_breakdown": {"skills": 0-100, "experience": 0-100, "domain_projects": 0-100}\n'
        '- "detailed_breakdown": array of 4-5 objects: {"category":"Skills|Experience|Domain & Projects|Education|Certifications & Tools", "what_found":"short summary", "tags":["tag1","tag2","tag3"], "extra_count":0, "score":0-100, "label":"Excellent|Very Good|Good|Needs Work"}\n'
        '- "experience_items": array of {"role":"", "company":"", "duration":"", "highlights":["..."]}\n'
        '- "projects": array of {"name":"", "tech":["..."], "description":""}\n'
        '- "education": array of {"degree":"", "institution":"", "year":""}\n'
        '- "certifications": array of {"name":"", "issuer":"", "year":""}\n'
        '- "tools": array of tools/platforms\n'
        '- "languages": array of spoken/written languages\n'
        '- "strengths": array of 3-5 concrete "Why This CV Stands Out" bullets\n'
        '- "skill_coverage": array of 6-10 {"name":"Skill", "score":60-100}\n'
        '- "gaps_missing_keywords": array of 3-6 specific missing keywords or improvement suggestions\n'
        '- "ats_score": integer 0-100\n'
        '- "recommendation": 1-2 sentence recruiter recommendation.'
    )

    prompt = (
        f"Target Role Preference: {target_role}\n\n"
        f"Candidate Resume Text:\n{raw_text[:7500]}"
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

        merged_structured = _merge_structured_profile(parsed, fallback["structured_profile"])
        merged_structured["summary"] = summary

        return {
            "skills": merged_skills,
            "experience_level": exp_level,
            "summary": summary,
            "search_queries": queries[:6],
            "structured_profile": merged_structured,
            "used_ai": True,
        }
    except Exception as e:
        print(f"[STAGE 2 CV AI FALLBACK] {e}")
        return fallback
