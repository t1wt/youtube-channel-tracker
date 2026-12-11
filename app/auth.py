import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import BaseModel, Field, SecretStr, field_validator
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import LoginSession, User

router = APIRouter(prefix="/auth", tags=["auth"])
Database = Annotated[Session, Depends(get_db)]
SessionCookie = Annotated[str | None, Cookie(alias="session")]
hasher = PasswordHasher()
lifetime = timedelta(days=7)


class Credentials(BaseModel):
    login: str = Field(min_length=3, max_length=64, pattern=r"^[\w.-]+$")
    password: SecretStr = Field(min_length=8, max_length=128)

    @field_validator("login", mode="before")
    @classmethod
    def normalize_login(cls, value):
        return value.strip().lower() if isinstance(value, str) else value


class Profile(BaseModel):
    id: int
    login: str


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def current_user(db: Database, token: SessionCookie = None) -> User:
    if token:
        user = db.scalar(
            select(User).join(LoginSession).where(
                LoginSession.token_hash == digest(token),
                LoginSession.expires_at > datetime.now(timezone.utc),
            )
        )
        if user:
            return user
    raise HTTPException(401, "Требуется авторизация")


@router.post("/register", status_code=201, response_model=Profile)
def register(data: Credentials, db: Database):
    user = db.scalar(
        insert(User)
        .values(login=data.login, password_hash=hasher.hash(data.password.get_secret_value()))
        .on_conflict_do_nothing(index_elements=[User.login])
        .returning(User)
    )
    if user is None:
        raise HTTPException(409, "Логин занят")
    db.commit()
    return user


@router.post("/login", response_model=Profile)
def login(data: Credentials, response: Response, db: Database):
    user = db.scalar(select(User).where(User.login == data.login))
    error = HTTPException(401, "Неверный логин или пароль")
    if user is None:
        raise error
    try:
        hasher.verify(user.password_hash, data.password.get_secret_value())
    except VerifyMismatchError:
        raise error from None

    token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    db.execute(delete(LoginSession).where(LoginSession.expires_at <= now))
    db.add(LoginSession(token_hash=digest(token), user_id=user.id, expires_at=now + lifetime))
    db.commit()
    response.set_cookie("session", token, max_age=int(lifetime.total_seconds()), httponly=True, samesite="lax")
    return user


@router.get("/me", response_model=Profile)
def me(user: Annotated[User, Depends(current_user)]):
    return user


@router.post("/logout", status_code=204)
def logout(response: Response, db: Database, token: SessionCookie = None):
    if token:
        db.execute(delete(LoginSession).where(LoginSession.token_hash == digest(token)))
        db.commit()
    response.delete_cookie("session")
