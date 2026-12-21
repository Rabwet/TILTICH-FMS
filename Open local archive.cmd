@echo off
cd /d "%~dp0"
title Tiltich Smart Farm
set PORT=4317
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 to run Tiltich.
  pause
  exit /b 1
)
if not exist "dist\app.js" (
  echo Build the app with npm run build first.
  pause
  exit /b 1
)
node --disable-warning=ExperimentalWarning server.mjs --open
if errorlevel 1 pause
