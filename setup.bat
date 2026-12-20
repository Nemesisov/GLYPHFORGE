@echo off
REM GLYPHFORGE setup: copies Claude Code commands/settings and VS Code recommendations into place
cd /d "%~dp0"
if not exist ".claude\commands" mkdir ".claude\commands"
if not exist ".vscode" mkdir ".vscode"
xcopy "_setup\claude\*" ".claude\" /E /I /Y >nul
xcopy "_setup\vscode\*" ".vscode\" /E /I /Y >nul
echo.
echo GLYPHFORGE setup done:
dir /b ".claude\commands"
echo.
echo Now run:  claude   and type  /kickoff
pause
