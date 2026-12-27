@echo off
cd /d "%~dp0"
if exist .venv\Scripts\python.exe (
  .venv\Scripts\python.exe phone.py
) else (
  python phone.py
)
if errorlevel 1 pause
