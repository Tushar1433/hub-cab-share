from __future__ import annotations

from datetime import datetime, timedelta, timezone
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt

from config import Settings, get_settings
from models import UserProfile

bearer_scheme = HTTPBearer(auto_error=False)


def create_access_token(user: UserProfile, settings: Settings | None = None) -> str:
    """Create a signed JWT access token for a demo or authenticated user."""
    cfg = settings or get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user.id,
        "name": user.name,
        "gender": user.gender,
        "phone": user.phone,
        "verified": user.verified,
        "role": user.role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=cfg.jwt_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, cfg.jwt_secret, algorithm=cfg.jwt_algorithm)


def decode_access_token(token: str, settings: Settings | None = None) -> UserProfile:
    """Decode and validate a JWT access token."""
    cfg = settings or get_settings()
    try:
        payload = jwt.decode(token, cfg.jwt_secret, algorithms=[cfg.jwt_algorithm])
        return UserProfile(
            id=payload["sub"],
            name=payload["name"],
            gender=payload["gender"],
            phone=payload["phone"],
            verified=bool(payload.get("verified", True)),
            role=payload.get("role", "passenger"),
            created_at=datetime.fromtimestamp(payload["iat"], tz=timezone.utc),
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired authentication token: {exc}",
        ) from exc


async def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    settings: Settings = Depends(get_settings),
) -> UserProfile | None:
    """Return UserProfile if a valid Bearer JWT is supplied, otherwise None."""
    if credentials is None:
        return None
    return decode_access_token(credentials.credentials, settings)
