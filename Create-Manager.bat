@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
 echo Run Start-Windows.bat once before creating a local manager.
 pause
 exit /b 1
)
echo Enter your email in lowercase for BOTH Username and Email address.
echo Choose a new password with 10 or more characters. Typing is hidden.
".venv\Scripts\python.exe" manage.py createsuperuser
pause
