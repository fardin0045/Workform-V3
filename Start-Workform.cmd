@echo off
setlocal
cd /d "%~dp0"
title Workform V3
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" >nul 2>&1
if errorlevel 1 (
 echo Install Node.js 24 LTS x64 from https://nodejs.org/ and reopen this file.
 pause
 exit /b 1
)
if exist "node_modules\.workform-installed" goto serve
echo Installing packages. Keep this window open and stay online.
call npm ci --no-audit --no-fund
if errorlevel 1 goto fail
echo installed>node_modules\.workform-installed
:serve
echo Starting Workform. The first run downloads MongoDB. Stop with Ctrl+C.
node server.js --open
if errorlevel 1 goto fail
exit /b 0
:fail
echo See README.md for help. Check your internet connection and stop any earlier Workform server.
pause
exit /b 1
