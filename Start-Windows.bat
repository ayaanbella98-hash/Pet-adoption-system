@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  where py >nul 2>nul
  if errorlevel 1 (
    python -m venv .venv
  ) else (
    py -3 -m venv .venv
  )
)
set "PY=.venv\Scripts\python.exe"
if not exist "%PY%" goto error
"%PY%" -c "import django; assert django.VERSION[:2] == (5, 2)" >nul 2>nul
if errorlevel 1 (
  "%PY%" -m pip install -r requirements.txt
  if errorlevel 1 goto error
)
"%PY%" manage.py migrate --noinput
if errorlevel 1 goto error
"%PY%" manage.py check
if errorlevel 1 goto error
echo PawHaven is starting. Open http://127.0.0.1:8000/ when ready.
"%PY%" manage.py runserver 127.0.0.1:8000
if errorlevel 1 goto error
exit /b 0
:error
echo Check Python 3.12 or 3.13 and your internet connection for first setup.
pause
exit /b 1
