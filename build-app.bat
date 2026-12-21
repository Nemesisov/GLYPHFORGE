@echo off
REM Builds the Windows desktop app and puts the finished files in the folder "GLYPHFORGE-App".
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 22 or newer is missing. Install it from https://nodejs.org & goto fail)
where cargo >nul 2>nul || (echo Rust is missing. Run: winget install Rustlang.Rustup  ^(see README, "Build it yourself"^) & goto fail)
if not exist node_modules (call npm ci || goto fail)
call npm run tauri:build || goto fail
for /f %%v in ('node -p "require('./package.json').version"') do set VER=%%v
if exist GLYPHFORGE-App rmdir /s /q GLYPHFORGE-App
mkdir GLYPHFORGE-App
copy /y "src-tauri\target\release\glyphforge.exe" "GLYPHFORGE-App\GLYPHFORGE.exe" >nul || goto fail
copy /y "src-tauri\target\release\bundle\nsis\GLYPHFORGE_%VER%_x64-setup.exe" "GLYPHFORGE-App\" >nul
copy /y "src-tauri\target\release\bundle\msi\GLYPHFORGE_%VER%_x64_en-US.msi" "GLYPHFORGE-App\" >nul
echo.
echo Done. Your app is in: %~dp0GLYPHFORGE-App
echo   GLYPHFORGE.exe  = run directly, no install needed
echo   *-setup.exe / *.msi = installers
start "" explorer "%~dp0GLYPHFORGE-App"
pause
exit /b 0
:fail
echo.
echo Build failed - see the messages above.
pause
exit /b 1
