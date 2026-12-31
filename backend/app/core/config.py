"""Typed application configuration using pydantic-settings."""

from __future__ import annotations

import json
import secrets
from pathlib import Path
from typing import Literal

from pydantic import PrivateAttr, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

AppEnvironment = Literal["development", "test", "production"]
SameSitePolicy = Literal["lax", "strict", "none"]

BACKEND_DIR = Path(__file__).resolve().parents[2]
CANONICAL_ENV_FILE = BACKEND_DIR / ".env"

_PLACEHOLDER_MARKERS = (
    "ep-example",
    "your-neon-host",
    "example.neon.tech",
    "user:password@",
    "<password>",
    "<user>",
)

_JWT_PLACEHOLDERS = {
    "",
    "change-me",
    "changeme",
    "secret",
    "dev-secret",
    "your-secret-key",
    "0" * 64,
    "f" * 64,
}

_SUPPORTED_PG_DRIVERS = {
    "postgres",
    "postgresql",
    "postgresql+psycopg",
    "postgresql+asyncpg",
}


def is_placeholder_database_url(raw_url: str) -> bool:
    """Return True when a database URL still uses documented placeholder values."""
    lowered = raw_url.lower()
    return any(marker in lowered for marker in _PLACEHOLDER_MARKERS)


def redact_database_url(raw_url: str | None) -> str:
    """Render a database URL with password masked for safe diagnostic output."""
    if not raw_url:
        return "<not_configured>"
    try:
        return make_url(raw_url).render_as_string(hide_password=True)
    except Exception:
        return "<invalid_database_url>"


def normalize_database_url(raw_url: str, *, field_label: str) -> str:
    """Validate and normalize PostgreSQL URLs to `postgresql+psycopg://`.

    Accepts standard Neon URLs (`postgresql://` / `postgres://`) as well as
    explicit SQLAlchemy dialects (`postgresql+psycopg://`, `postgresql+asyncpg://`)
    while preserving username, percent-encoded passwords, host, port, database
    name, and security query parameters (`sslmode`, `channel_binding`) verbatim.
    """
    if is_placeholder_database_url(raw_url):
        raise ValueError(
            f"{field_label} contains an example placeholder value; "
            "provide real credentials or leave it unset."
        )

    try:
        parsed = make_url(raw_url)
    except ArgumentError as exc:
        raise ValueError(f"{field_label} must be a valid PostgreSQL connection URL.") from exc

    if parsed.drivername not in _SUPPORTED_PG_DRIVERS:
        raise ValueError(
            f"{field_label} must use PostgreSQL scheme ('postgresql://' or 'postgresql+psycopg://')."
        )

    if not parsed.host or not parsed.database:
        raise ValueError(f"{field_label} must include both host and database name.")

    normalized = parsed.set(drivername="postgresql+psycopg")
    return normalized.render_as_string(hide_password=False)


def extract_neon_identity(raw_url: str) -> tuple[bool, bool, str, str]:
    """Return `(is_neon, is_pooler, normalized_base_endpoint, database)` without credentials."""
    parsed = make_url(raw_url)
    host = (parsed.host or "").lower()
    database = parsed.database or ""
    if not host.endswith(".neon.tech"):
        return False, False, host, database
    labels = host.split(".")
    endpoint = labels[0]
    is_pooler = endpoint.endswith("-pooler")
    base_endpoint = endpoint.removesuffix("-pooler")
    rest = ".".join(labels[1:])
    return True, is_pooler, f"{base_endpoint}.{rest}", database


def validate_database_url(raw_value: object, *, field_label: str) -> SecretStr | None:
    """Normalize and wrap a PostgreSQL URL in SecretStr without leaking secrets."""
    if raw_value is None:
        return None

    text_value = (
        raw_value.get_secret_value() if isinstance(raw_value, SecretStr) else str(raw_value)
    ).strip()

    if not text_value:
        return None

    normalized = normalize_database_url(text_value, field_label=field_label)
    return SecretStr(normalized)


def _validate_neon_pair(
    runtime_url: str | None,
    direct_url: str | None,
    *,
    runtime_name: str,
    direct_name: str,
) -> tuple[bool, str, str] | None:
    """Validate Neon pooler/direct endpoint roles and return target identity if Neon."""
    runtime_id = extract_neon_identity(runtime_url) if runtime_url else None
    direct_id = extract_neon_identity(direct_url) if direct_url else None

    if runtime_id and runtime_id[0] and not runtime_id[1]:
        raise ValueError(
            f"{runtime_name} targets a direct Neon endpoint; "
            "use the '-pooler' endpoint for runtime queries."
        )
    if direct_id and direct_id[0] and direct_id[1]:
        raise ValueError(
            f"{direct_name} targets a pooled Neon endpoint ('-pooler'); "
            "migrations require the direct endpoint."
        )

    if runtime_id and direct_id and (runtime_id[0] or direct_id[0]):
        if runtime_id[2] != direct_id[2] or runtime_id[3] != direct_id[3]:
            raise ValueError(
                f"{runtime_name} and {direct_name} must target the same "
                "Neon compute branch and database."
            )
        return (True, runtime_id[2], runtime_id[3])

    if runtime_id and runtime_id[0]:
        return (True, runtime_id[2], runtime_id[3])
    if direct_id and direct_id[0]:
        return (True, direct_id[2], direct_id[3])
    return None


def is_valid_hex_256_secret(value: str) -> bool:
    """Verify 64 hexadecimal chars decoding cleanly to 32 random bytes."""
    candidate = value.strip()
    if len(candidate) != 64 or candidate.lower() in _JWT_PLACEHOLDERS:
        return False
    try:
        decoded = bytes.fromhex(candidate)
    except ValueError:
        return False
    return len(decoded) == 32


class Settings(BaseSettings):
    """Application settings loaded from environment variables and backend/.env."""

    model_config = SettingsConfigDict(
        env_file=CANONICAL_ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
        hide_input_in_errors=True,
    )

    app_name: str = "Quriosity API"
    service_name: str = "quriosity-api"
    app_env: AppEnvironment = "development"
    api_v1_prefix: str = "/api/v1"
    log_level: str = "INFO"

    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]

    # Neon PostgreSQL dual-connection configuration (ADR-002).
    database_required: bool = False
    database_url: SecretStr | None = None
    database_url_direct: SecretStr | None = None

    # Isolated disposable test database configuration (never falls back from prod/dev).
    test_database_url: SecretStr | None = None
    test_database_url_direct: SecretStr | None = None

    database_connect_timeout_seconds: float = 10.0
    database_command_timeout_seconds: float = 10.0
    database_health_timeout_seconds: float = 8.0
    database_migration_command_timeout_seconds: float = 60.0

    # Authentication & session configuration (Phase 0E).
    jwt_secret_key: SecretStr | None = None
    jwt_issuer: str = "quriosity-api"
    jwt_audience: str = "quriosity-web"
    access_token_expire_minutes: int = 15
    dev_access_token_ttl_seconds: int | None = None
    refresh_token_expire_days: int = 7

    cookie_secure: bool | None = None
    cookie_samesite: SameSitePolicy = "lax"
    refresh_cookie_name: str = "quriosity_refresh_token"
    refresh_cookie_path: str = "/api/v1/auth"

    auth_rate_limit_max_attempts: int = 10
    auth_rate_limit_window_seconds: int = 60
    curriculum_cache_ttl_seconds: float = 60.0

    # Configurable Circuit Studio / IR v1 safety limits (ADR-004 / ADR-008).
    circuit_max_qubits: int = 16
    circuit_max_clbits: int = 16
    circuit_max_operations: int = 500
    circuit_max_payload_bytes: int = 131_072

    # Simulation Engine & Worker coordinator limits (Phase 3, ADR-003 / ADR-008).
    simulation_require_active_worker: bool = True
    simulation_worker_heartbeat_ttl_seconds: float = 30.0
    simulation_statevector_max_qubits: int = 12
    simulation_max_shots: int = 8192
    simulation_max_wall_time_seconds: float = 15.0
    simulation_max_result_bytes: int = 524_288
    simulation_user_max_running: int = 2
    simulation_user_max_active: int = 5
    simulation_rate_limit_max_requests: int = 20
    simulation_rate_limit_window_seconds: int = 60
    simulation_retention_days: int = 30

    worker_runner_backend: Literal["docker", "restricted_subprocess"] = "restricted_subprocess"
    worker_docker_image: str = "quriosity-worker-runner:latest"
    worker_max_concurrent_jobs: int = 2
    worker_memory_mb: int = 512
    worker_lease_seconds: int = 30
    worker_heartbeat_interval_seconds: float = 8.0
    worker_poll_interval_seconds: float = 1.0
    worker_max_attempts: int = 2

    _ephemeral_dev_jwt_secret: str | None = PrivateAttr(default=None)

    @field_validator("cors_origins", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> object:
        if isinstance(value, str):
            stripped = value.strip()
            if not stripped:
                return []
            if stripped.startswith("["):
                return json.loads(stripped)
            return [origin.strip() for origin in stripped.split(",") if origin.strip()]
        return value

    @field_validator("cors_origins")
    @classmethod
    def reject_wildcard_cors(cls, value: list[str]) -> list[str]:
        if any(origin.strip() == "*" for origin in value):
            raise ValueError("Wildcard '*' origin is prohibited with credentialed CORS.")
        return [origin.rstrip("/") for origin in value if origin.strip()]

    @field_validator("api_v1_prefix")
    @classmethod
    def normalize_prefix(cls, value: str) -> str:
        prefix = value.strip()
        if not prefix.startswith("/"):
            prefix = f"/{prefix}"
        return prefix.rstrip("/") or "/api/v1"

    @field_validator("database_url", mode="before")
    @classmethod
    def validate_runtime_db_url(cls, value: object) -> SecretStr | None:
        return validate_database_url(value, field_label="DATABASE_URL")

    @field_validator("database_url_direct", mode="before")
    @classmethod
    def validate_direct_db_url(cls, value: object) -> SecretStr | None:
        return validate_database_url(value, field_label="DATABASE_URL_DIRECT")

    @field_validator("test_database_url", mode="before")
    @classmethod
    def validate_test_runtime_db_url(cls, value: object) -> SecretStr | None:
        return validate_database_url(value, field_label="TEST_DATABASE_URL")

    @field_validator("test_database_url_direct", mode="before")
    @classmethod
    def validate_test_direct_db_url(cls, value: object) -> SecretStr | None:
        return validate_database_url(value, field_label="TEST_DATABASE_URL_DIRECT")

    @field_validator("jwt_secret_key", mode="before")
    @classmethod
    def normalize_jwt_secret(cls, value: object) -> SecretStr | None:
        if value is None:
            return None
        text_value = (
            value.get_secret_value() if isinstance(value, SecretStr) else str(value)
        ).strip()
        if not text_value:
            return None
        if text_value.lower() in _JWT_PLACEHOLDERS:
            raise ValueError("JWT_SECRET_KEY uses a disallowed placeholder value.")
        return SecretStr(text_value)

    @field_validator(
        "database_connect_timeout_seconds",
        "database_command_timeout_seconds",
        "database_health_timeout_seconds",
        "database_migration_command_timeout_seconds",
    )
    @classmethod
    def validate_positive_timeout(cls, value: float) -> float:
        if value <= 0:
            raise ValueError("Database timeout settings must be positive.")
        return value

    @field_validator("dev_access_token_ttl_seconds")
    @classmethod
    def validate_dev_ttl(cls, value: int | None) -> int | None:
        if value is not None and value < 3:
            raise ValueError("DEV_ACCESS_TOKEN_TTL_SECONDS must be at least 3 seconds when set.")
        return value

    @field_validator(
        "access_token_expire_minutes",
        "refresh_token_expire_days",
        "auth_rate_limit_max_attempts",
        "auth_rate_limit_window_seconds",
    )
    @classmethod
    def validate_positive_ints(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("Authentication lifetime and rate-limit values must be positive.")
        return value

    @model_validator(mode="after")
    def validate_environment_policies(self) -> Settings:
        dev_target = _validate_neon_pair(
            self.get_database_url(),
            self.get_direct_database_url(),
            runtime_name="DATABASE_URL",
            direct_name="DATABASE_URL_DIRECT",
        )
        test_target = _validate_neon_pair(
            self.get_test_database_url(),
            self.get_test_direct_database_url(),
            runtime_name="TEST_DATABASE_URL",
            direct_name="TEST_DATABASE_URL_DIRECT",
        )

        if dev_target and test_target and dev_target == test_target:
            raise ValueError(
                "TEST_DATABASE_* and DATABASE_* must target isolated branches or databases."
            )

        if self.app_env == "production":
            if self.dev_access_token_ttl_seconds is not None:
                raise ValueError("DEV_ACCESS_TOKEN_TTL_SECONDS is forbidden in production.")
            if self.cookie_secure is False:
                raise ValueError("COOKIE_SECURE cannot be false in production.")
            if "worker_runner_backend" not in self.model_fields_set:
                self.worker_runner_backend = "docker"
            elif self.worker_runner_backend != "docker":
                raise ValueError(
                    "Production WORKER_RUNNER_BACKEND must be 'docker' for container isolation."
                )
            raw_secret = self.jwt_secret_key.get_secret_value() if self.jwt_secret_key else ""
            if not is_valid_hex_256_secret(raw_secret):
                raise ValueError(
                    "Production JWT_SECRET_KEY must be a 64-character hexadecimal string "
                    "decoding to 32 random bytes."
                )

        return self

    @property
    def effective_cookie_secure(self) -> bool:
        """Return whether Secure cookie flag is active (always True in production)."""
        if self.app_env == "production":
            return True
        return bool(self.cookie_secure) if self.cookie_secure is not None else False

    def get_jwt_secret_key(self) -> str:
        """Return configured JWT signing key or ephemeral process-local dev/test key."""
        if self.jwt_secret_key is not None:
            return self.jwt_secret_key.get_secret_value()
        if self.app_env == "production":
            raise RuntimeError("JWT_SECRET_KEY is required in production.")
        if self._ephemeral_dev_jwt_secret is None:
            self._ephemeral_dev_jwt_secret = secrets.token_hex(32)
        return self._ephemeral_dev_jwt_secret

    def get_database_url(self) -> str | None:
        """Return the normalized pooled runtime DATABASE_URL string if configured."""
        return self.database_url.get_secret_value() if self.database_url else None

    def get_direct_database_url(self) -> str | None:
        """Return the normalized direct migration URL if configured; never falls back to pooled."""
        return self.database_url_direct.get_secret_value() if self.database_url_direct else None

    def get_test_database_url(self) -> str | None:
        """Return the normalized disposable TEST_DATABASE_URL string if configured."""
        return self.test_database_url.get_secret_value() if self.test_database_url else None

    def get_test_direct_database_url(self) -> str | None:
        """Return the normalized disposable TEST_DATABASE_URL_DIRECT string if configured."""
        return (
            self.test_database_url_direct.get_secret_value()
            if self.test_database_url_direct
            else None
        )


def resolve_migration_url(
    settings: Settings | None = None, *, use_test_db: bool = False
) -> str | None:
    """Resolve the direct unpooled URL for Alembic migrations; never falls back to pooled."""
    resolved = settings or Settings()
    if use_test_db:
        return resolved.get_test_direct_database_url()
    return resolved.get_direct_database_url()
