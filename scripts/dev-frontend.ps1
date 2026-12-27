$ErrorActionPreference = "Stop"
$frontendDir = Join-Path $PSScriptRoot "..\frontend"

Push-Location $frontendDir
try {
    npm run dev
}
finally {
    Pop-Location
}
