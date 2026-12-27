param(
    [ValidateSet("heads", "history", "current", "offline", "upgrade")]
    [string]$Command = "heads",
    [switch]$TestDb
)

$ErrorActionPreference = "Stop"
$backendDir = Join-Path $PSScriptRoot "..\backend"
$venvAlembic = Join-Path $backendDir ".venv\Scripts\alembic.exe"

if (-not (Test-Path $venvAlembic)) {
    throw "Alembic executable not found in backend\.venv\Scripts."
}

$xArgs = @()
if ($TestDb) {
    $xArgs = @("-x", "use_test_db=true")
}

Push-Location $backendDir
try {
    switch ($Command) {
        "heads" { & $venvAlembic heads }
        "history" { & $venvAlembic history --verbose }
        "current" { & $venvAlembic @xArgs current }
        "offline" { & $venvAlembic @xArgs upgrade head --sql }
        "upgrade" { & $venvAlembic @xArgs upgrade head }
    }
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
