@echo off
setlocal
cd /d "%~dp0"

call npm run make
if errorlevel 1 (
  echo Paketleme basarisiz.
  exit /b 1
)

pause
