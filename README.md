# JobHunter AI — Phase 1 starter

This is the initial project scaffold for a personal job-discovery assistant.
It does **not** yet contain live job-source credentials or a finished AI matcher.
It provides the backend foundation, PostgreSQL configuration, job deduplication model,
a Telegram notification helper, and starter source connectors for public Greenhouse
and Lever job boards.

## What this phase does
- Starts a FastAPI backend.
- Connects to PostgreSQL when `DATABASE_URL` is configured.
- Stores normalized jobs with a unique source/job identifier.
- Avoids inserting the same source job twice.
- Includes a Telegram test-message endpoint.
- Includes public Greenhouse and Lever connector examples (board slugs must be configured).

## Requirements on Windows
1. Install Python 3.11+.
2. Install Node.js LTS (for the dashboard phase).
3. Install VS Code.
4. Create a Telegram bot with BotFather and get the bot token.
5. Create a Supabase project for hosted PostgreSQL, or use local PostgreSQL.

## Backend setup (PowerShell)
```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```
Edit `.env` and set `DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, and `TELEGRAM_CHAT_ID`.

For Supabase, use the PostgreSQL connection string from Project Settings -> Database.
Keep credentials private. Do not paste passwords or API keys into chat.

Start the backend:
```powershell
uvicorn app.main:app --reload
```
Open `http://127.0.0.1:8000/docs` to view the API.

## Test endpoints
- `GET /health`
- `POST /telegram/test` with JSON: `{"message":"JobHunter AI test message"}`

## Important next steps
1. Add and test job search providers with coverage for Pakistan/Karachi.
2. Upload and parse the user's current CV.
3. Build the user-specific search profile.
4. Add AI matching and eligibility explanations.
5. Add a scheduler and Telegram notifications for only newly discovered, active jobs.
6. Build the React dashboard.
7. Deploy backend + scheduled worker with a reliable always-on option.

## Free-tier caveats
Free hosting is useful for development, but some free database/app services pause or sleep.
A service that sleeps cannot guarantee a check every two hours. We will verify the current limits
before selecting production hosting. Supabase currently lists a 500 MB free Postgres database
and says inactive free projects may pause; see its official pricing/FAQ pages.
