@echo off
setlocal
cd /d "%~dp0"
where python >nul 2>nul || (echo Python 3.11+ is required. & pause & exit /b 1)
where node >nul 2>nul || (echo Node.js 20+ is required. & pause & exit /b 1)
if not exist .venv python -m venv .venv
call .venv\Scripts\activate.bat
python -m pip install -r requirements.txt
if not exist node_modules npm ci
if not exist dist npm run build
start "Baseer AI server" cmd /c "call .venv\Scripts\activate.bat && uvicorn server.app:app --host 127.0.0.1 --port 8000"
timeout /t 2 /nobreak >nul
start http://127.0.0.1:8000
 echo.
echo Baseer AI is running at http://127.0.0.1:8000
echo Close the server window to stop it.
endlocal
