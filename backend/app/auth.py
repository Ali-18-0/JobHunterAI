import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from dotenv import load_dotenv
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from .database import get_db
from .models import User

load_dotenv()

ENV = os.getenv("ENV", "development").strip().lower()
_env_jwt_secret = os.getenv("JWT_SECRET_KEY", "").strip()
if _env_jwt_secret:
    SECRET_KEY = _env_jwt_secret
elif ENV == "production":
    raise RuntimeError("JWT_SECRET_KEY environment variable must be set when ENV=production.")
else:
    SECRET_KEY = secrets.token_urlsafe(48)
    print("[AUTH SECURITY] JWT_SECRET_KEY not set; generated ephemeral runtime secret for local development.")

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 12

# Dynamic boot ID: automatically invalidates all active tokens whenever the backend restarts
SERVER_BOOT_ID = str(uuid.uuid4())

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(
    data: dict,
    expires_delta: Optional[timedelta] = None,
    persistent_mobile: bool = False,
) -> str:
    to_encode = data.copy()
    if persistent_mobile:
        # Mobile sessions are persistent until explicit Sign Out or admin suspension/deletion.
        to_encode.update({
            "client": "mobile",
            "persistent": True,
        })
    else:
        expire = datetime.utcnow() + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
        to_encode.update({
            "exp": expire,
            "boot_id": SERVER_BOOT_ID,
        })
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        is_persistent_mobile = (
            payload.get("client") == "mobile" and payload.get("persistent") is True
        )
        if not is_persistent_mobile and payload.get("boot_id") != SERVER_BOOT_ID:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session invalidated because the server restarted. Please sign in again.",
            )
        return payload
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token. Please sign in again.",
        )


def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> User:
    payload = decode_access_token(token)
    user_id = payload.get("sub")
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )
    user = db.query(User).filter(User.id == int(user_id)).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account no longer exists.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been suspended by the administrator.",
        )
    # Throttled real last_active_at update on authenticated requests (every 15s)
    now_utc = datetime.now(timezone.utc)
    prev_dt = user.last_active_at
    if prev_dt is not None and prev_dt.tzinfo is None:
        prev_dt = prev_dt.replace(tzinfo=timezone.utc)
    if prev_dt is None or (now_utc - prev_dt) >= timedelta(seconds=15):
        try:
            user.last_active_at = now_utc
            db.commit()
        except Exception:
            db.rollback()
    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges required.",
        )
    return current_user