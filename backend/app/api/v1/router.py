"""Root router for API v1."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import artifacts, auth, circuits, health, learning

api_v1_router = APIRouter()
api_v1_router.include_router(health.router)
api_v1_router.include_router(auth.router)
api_v1_router.include_router(learning.router)
api_v1_router.include_router(circuits.router)
api_v1_router.include_router(artifacts.router)
