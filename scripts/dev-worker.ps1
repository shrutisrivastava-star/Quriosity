$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$BackendDir = Join-Path $RepoRoot "backend"
$WorkerPython = Join-Path $RepoRoot "worker\.venv\Scripts\python.exe"

if (-not (Test-Path $WorkerPython)) {
    Write-Error "Worker virtual environment not found at $WorkerPython. Run: py -3.13 -m venv worker/.venv ; worker/.venv/Scripts/pip install -r worker/requirements.txt"
    exit 1
}

$env:PYTHONPATH = "$RepoRoot;$BackendDir"
Push-Location $BackendDir
try {
    & $WorkerPython -m worker.coordinator @args
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
