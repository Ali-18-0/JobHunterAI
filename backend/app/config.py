import os
from dotenv import load_dotenv

load_dotenv()

class Settings:
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./jobs.db")
    telegram_bot_token: str = os.getenv("TELEGRAM_BOT_TOKEN", "")
    telegram_chat_id: str = os.getenv("TELEGRAM_CHAT_ID", "")

    DATABASE_URL: str = database_url
    TELEGRAM_BOT_TOKEN: str = telegram_bot_token
    TELEGRAM_CHAT_ID: str = telegram_chat_id

    GREENHOUSE_BOARDS: list[str] = ["gitlab", "canonical", "automattic", "figma", "stripe", "coinbase", "vercel"]
    LEVER_BOARDS: list[str] = ["netflix", "palantir", "plaid", "anchorage", "shieldai"]
    ASHBY_BOARDS: list[str] = ["linear", "ramp", "replit", "vanta", "deel", "perplexity"]

settings = Settings()