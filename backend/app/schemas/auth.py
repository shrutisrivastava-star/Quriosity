"""Pydantic request and response schemas for authentication."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, field_validator


class RegisterRequest(BaseModel):
    """Registration payload for a new learner account."""

    email: EmailStr
    display_name: str = Field(..., min_length=2, max_length=100)
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("display_name")
    @classmethod
    def validate_display_name(cls, value: str) -> str:
        trimmed = value.strip()
        if len(trimmed) < 2:
            raise ValueError("Display name must contain at least 2 visible characters.")
        return trimmed

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if len(value) < 8 or not value.strip():
            raise ValueError("Password must be at least 8 characters and not whitespace-only.")
        if not any(ch.isalpha() for ch in value) or not any(ch.isdigit() for ch in value):
            raise ValueError("Password must include at least one letter and one number.")
        return value


class LoginRequest(BaseModel):
    """Login payload for credential verification."""

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class UserPublic(BaseModel):
    """Public learner profile returned to authenticated clients (never secrets)."""

    id: UUID
    email: str
    display_name: str
    is_active: bool
    created_at: datetime


class AuthSessionData(BaseModel):
    """Access token and learner profile payload returned on auth transitions."""

    access_token: str
    token_type: Literal["Bearer"] = "Bearer"
    expires_in: int
    user: UserPublic


class LogoutData(BaseModel):
    """Result payload returned on session logout."""

    revoked: bool = True
