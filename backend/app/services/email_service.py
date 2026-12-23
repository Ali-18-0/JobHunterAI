import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from ..models import Job

def send_email_alert(smtp_email: str, app_password: str, recipients_str: str, subject: str, html_body: str) -> bool:
    if not smtp_email or not app_password or not recipients_str:
        return False

    recipients = [e.strip() for e in recipients_str.split(",") if "@" in e.strip()]
    if not recipients:
        return False

    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = f"JobHunter AI <{smtp_email}>"
        msg["To"] = ", ".join(recipients)
        msg.attach(MIMEText(html_body, "html"))

        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=15) as server:
            server.login(smtp_email.strip(), app_password.strip())
            server.sendmail(smtp_email.strip(), recipients, msg.as_string())
        return True
    except Exception:
        return False

def format_jobs_email_html(jobs: list[Job]) -> str:
    cards = ""
    for job in jobs:
        eligibility = "Fresher / Student Friendly" if job.is_fresher_friendly else "Entry / Standard"
        cards += f"""
        <div style="border:1px solid #e2e8f0; border-radius:8px; padding:16px; margin-bottom:16px; font-family:Arial,sans-serif;">
            <h3 style="margin:0 0 6px 0; color:#1e293b;">{job.title} <span style="color:#4f46e5;">({job.match_score}% Match)</span></h3>
            <p style="margin:4px 0; color:#475569; font-size:14px;">
                <strong>Company:</strong> {job.company} | <strong>Location:</strong> {job.location} ({job.work_mode})
            </p>
            <p style="margin:4px 0; color:#475569; font-size:14px;">
                <strong>Type:</strong> {job.job_type} | <strong>Stipend:</strong> {job.stipend_status} | <strong>Eligibility:</strong> {eligibility}
            </p>
            <p style="margin:8px 0; color:#0f172a; font-size:13px;">
                <strong>Best CV:</strong> {job.best_cv_name or 'General CV'}<br/>
                <strong>Why it matches:</strong> {job.match_reason}
            </p>
            <a href="{job.apply_url}" style="display:inline-block; background:#4f46e5; color:#ffffff; padding:8px 16px; text-decoration:none; border-radius:6px; font-size:13px; font-weight:bold;">
                Apply Now
            </a>
        </div>
        """
    return f"""
    <html>
      <body style="background:#f8fafc; padding:20px; font-family:Arial,sans-serif;">
        <h2 style="color:#0f172a;">JobHunter AI — {len(jobs)} New Job Matches Found!</h2>
        {cards}
      </body>
    </html>
    """