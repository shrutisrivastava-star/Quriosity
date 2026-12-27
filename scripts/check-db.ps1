param(
    [ValidateSet("dev", "test", "all")]
    [string]$Target = "dev",
    [switch]$RequireConfigured
)

$ErrorActionPreference = "Stop"
$backendDir = Join-Path $PSScriptRoot "..\backend"
$venvPython = Join-Path $backendDir ".venv\Scripts\python.exe"

if (-not (Test-Path $venvPython)) {
    throw "Backend virtual environment not found at $venvPython."
}

$pyCheck = @'
import asyncio
import sys
from sqlalchemy import text
from app.core.config import Settings, extract_neon_identity
from app.core.runtime import configure_windows_selector_event_loop
from app.db.engine import build_async_engine

configure_windows_selector_event_loop()

target_mode = sys.argv[1]
require_configured = "--require" in sys.argv

async def probe_endpoint(label: str, raw_url: str | None, *, pooled: bool, required: bool) -> bool:
    if not raw_url:
        if required:
            print(f"{label}: MISSING (required)", file=sys.stderr)
            return False
        print(f"{label}: not_configured (optional)")
        return True

    is_neon, is_pooler, _, db_name = extract_neon_identity(raw_url)
    engine = build_async_engine(raw_url, pooled=pooled)
    try:
        async with engine.connect() as conn:
            val = (await conn.execute(text("SELECT 1"))).scalar_one()
        role = "pooler" if is_pooler else "direct"
        provider = "neon" if is_neon else "postgres"
        print(f"{label}: ok (SELECT 1 -> {val}, provider={provider}, role={role}, db={db_name})")
        return True
    except Exception as exc:
        print(f"{label}: FAILED ({type(exc).__name__})", file=sys.stderr)
        return False
    finally:
        await engine.dispose()

async def main() -> int:
    try:
        settings = Settings()
    except Exception as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 1

    print(f"database_required={settings.database_required}")
    enforce_all = require_configured or settings.database_required

    checks: list[tuple[str, str | None, bool, bool]] = []
    if target_mode in {"dev", "all"}:
        checks.append(("DATABASE_URL", settings.get_database_url(), True, enforce_all))
        checks.append(("DATABASE_URL_DIRECT", settings.get_direct_database_url(), False, enforce_all))
    if target_mode in {"test", "all"}:
        checks.append(("TEST_DATABASE_URL", settings.get_test_database_url(), True, enforce_all))
        checks.append(("TEST_DATABASE_URL_DIRECT", settings.get_test_direct_database_url(), False, enforce_all))

    all_ok = True
    for label, url, pooled, req in checks:
        if not await probe_endpoint(label, url, pooled=pooled, required=req):
            all_ok = False

    return 0 if all_ok else 1

raise SystemExit(asyncio.run(main()))
'@

Push-Location $backendDir
try {
    if ($RequireConfigured) {
        $pyCheck | & $venvPython - $Target --require
    }
    else {
        $pyCheck | & $venvPython - $Target
    }
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
