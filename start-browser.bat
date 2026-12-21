@echo off
REM Runs GLYPHFORGE in your browser (use Chrome or Edge for WebGPU).
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 22 or newer is missing. Install it from https://nodejs.org & pause & exit /b 1)
if not exist node_modules (call npm ci || (pause & exit /b 1))
call npm run dev -- --open
pause
