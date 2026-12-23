import fitz  # PyMuPDF
from docx import Document
import io

KNOWN_SKILLS = [
    "python", "java", "c++", "c#", "c", "javascript", "typescript", "react", "node.js", "nodejs",
    "fastapi", "django", "flask", "html", "css", "tailwind", "sql", "postgresql", "mysql",
    "mongodb", "git", "github", "docker", "linux", "aws", "azure", "cloud", "devops",
    "playwright", "selenium", "postman", "api testing", "manual testing", "qa", "sqa",
    "automation", "machine learning", "deep learning", "ai", "generative ai", "nlp",
    "pandas", "numpy", "data analysis", "power bi", "excel", "cybersecurity", "soc",
    "networking", "rest api", "oop", "data structures", "algorithms", "android", "flutter"
]

def extract_text_from_file(filename: str, file_bytes: bytes) -> str:
    ext = filename.lower().split(".")[-1]
    text = ""
    if ext == "pdf":
        doc = fitz.open(stream=file_bytes, filetype="pdf")
        for page in doc:
            text += page.get_text() + "\n"
    elif ext in ["docx", "doc"]:
        doc = Document(io.BytesIO(file_bytes))
        for para in doc.paragraphs:
            text += para.text + "\n"
    else:
        raise ValueError("Sirf PDF aur DOCX files supported hain.")
    return text.strip()

def extract_skills_from_text(text: str) -> list[str]:
    text_low = text.lower()
    found = []
    for skill in KNOWN_SKILLS:
        if skill in ["c", "ai", "qa", "ml"]:
            # Exact word check for very short terms
            import re
            if re.search(rf"\b{re.escape(skill)}\b", text_low):
                found.append(skill.upper() if len(skill) <= 3 else skill.title())
        elif skill in text_low:
            found.append(skill.title())
    return sorted(list(set(found)))