from ..models import Job
from ..notifier import send_email_alert as _shared_send_email_alert


def send_email_alert(
    smtp_email: str = "",
    app_password: str = "",
    recipients_str: str = "",
    subject: str = "",
    html_body: str = "",
    sender_name: str = "JobHunter AI",
) -> bool:
    """Delegate to the unified Brevo-first email sender in app.notifier."""
    return _shared_send_email_alert(
        smtp_email=smtp_email,
        app_password=app_password,
        recipients_str=recipients_str,
        subject=subject,
        html_body=html_body,
        sender_name=sender_name,
    )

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