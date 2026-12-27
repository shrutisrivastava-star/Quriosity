"""FastAPI application factory for Quriosity API."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.ext.asyncio import AsyncEngine

from app.api.v1.health import ReadinessCheck
from app.api.v1.router import api_v1_router
from app.core.config import Settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging
from app.core.runtime import configure_windows_selector_event_loop
from app.db.engine import build_async_engine
from app.db.session import create_session_factory

configure_windows_selector_event_loop()

logger = logging.getLogger(__name__)


def create_app(
    settings: Settings | None = None,
    readiness_checks: dict[str, ReadinessCheck] | None = None,
) -> FastAPI:
    """Create and configure a FastAPI application instance."""
    resolved_settings = settings or Settings()
    configure_logging(resolved_settings.log_level)

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI) -> AsyncIterator[None]:
        logger.info(
            "Starting %s (service=%s, env=%s)",
            resolved_settings.app_name,
            resolved_settings.service_name,
            resolved_settings.app_env,
        )
        engine: AsyncEngine | None = None
        runtime_url = resolved_settings.get_database_url()
        if runtime_url:
            engine = build_async_engine(
                runtime_url,
                pooled=True,
                connect_timeout_seconds=resolved_settings.database_connect_timeout_seconds,
                command_timeout_seconds=resolved_settings.database_command_timeout_seconds,
            )
            app_instance.state.db_engine = engine
            app_instance.state.db_session_factory = create_session_factory(engine)
        else:
            app_instance.state.db_engine = None
            app_instance.state.db_session_factory = None

        try:
            yield
        finally:
            if engine is not None:
                await engine.dispose()
            app_instance.state.db_engine = None
            app_instance.state.db_session_factory = None
            logger.info("Shutting down %s", resolved_settings.app_name)

    application = FastAPI(
        title=resolved_settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
    )
    application.state.settings = resolved_settings
    application.state.readiness_checks = readiness_checks or {}
    application.state.db_engine = None
    application.state.db_session_factory = None

    if resolved_settings.cors_origins:
        application.add_middleware(
            CORSMiddleware,
            allow_origins=resolved_settings.cors_origins,
            allow_credentials=True,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
            allow_headers=["Content-Type", "Authorization", "X-Request-ID", "X-Requested-With"],
        )

    @application.middleware("http")
    async def attach_request_id(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        incoming = request.headers.get("X-Request-ID", "").strip()
        request_id = incoming if incoming and len(incoming) <= 128 else str(uuid4())
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        return response

    register_exception_handlers(application)
    application.include_router(api_v1_router, prefix=resolved_settings.api_v1_prefix)
    return application


app = create_app()
