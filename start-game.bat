@echo off
title ANON SKIES - server
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js not found. Install it from https://nodejs.org & pause & exit /b 1)
if not exist node_modules\@dimforge call npm install
call npm run build
if errorlevel 1 (echo Build failed. & pause & exit /b 1)
set "CF=cloudflared"
if exist "%~dp0cloudflared.exe" set "CF=%~dp0cloudflared.exe"
start "ANON SKIES - link for friends" cmd /k ""%CF%" tunnel --url http://localhost:3000"
call npm start
pause