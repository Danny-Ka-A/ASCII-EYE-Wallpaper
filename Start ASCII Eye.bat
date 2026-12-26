@echo off
cd /d "%~dp0"
if exist "%~dp0runtime\electron.exe" (
  start "" "%~dp0runtime\electron.exe" "%~dp0."
) else (
  where npm >nul 2>nul
  if errorlevel 1 (
    echo Нужен Node.js: https://nodejs.org
    pause
    exit /b 1
  )
  if not exist "%~dp0node_modules\electron\dist\electron.exe" call npm install
  call npm start
)
