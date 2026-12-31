@echo off
setlocal
set "SCRIPT_DIR=%~dp0"
set "REPO_ROOT=%SCRIPT_DIR%.."
set "BACKEND_DIR=%REPO_ROOT%\backend"
set "WORKER_PY=%REPO_ROOT%\worker\.venv\Scripts\python.exe"

if not exist "%WORKER_PY%" (
  echo Worker virtual environment not found at "%WORKER_PY%". 1>&2
  exit /b 1
)

set "PYTHONPATH=%REPO_ROOT%;%BACKEND_DIR%"
pushd "%BACKEND_DIR%"
"%WORKER_PY%" -m worker.coordinator %*
set "RC=%ERRORLEVEL%"
popd
exit /b %RC%
