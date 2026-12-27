@echo off
cd /d "%~dp0"
if not exist dist\index.html (
  call pnpm build
  if errorlevel 1 goto failed
)
if exist .venv\Scripts\python.exe (
  .venv\Scripts\python.exe serve.py
) else (
  python serve.py
)
:failed
pause
