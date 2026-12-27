$ErrorActionPreference = "Stop"
$backendDir = Join-Path $PSScriptRoot "..\backend"
$venvPython = Join-Path $backendDir ".venv\Scripts\python.exe"

if (-not (Test-Path $venvPython)) {
    throw "Backend virtual environment not found at $venvPython. Run py -3.13 -m venv backend\.venv and install backend\requirements.txt first."
}

Push-Location $backendDir
try {
    & $venvPython -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000 --loop asyncio:SelectorEventLoop
}
finally {
    Pop-Location
}
