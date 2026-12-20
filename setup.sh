#!/usr/bin/env bash
# GLYPHFORGE setup for Linux: copies Claude Code commands/settings and VS Code recommendations into place
cd "$(dirname "$0")"
mkdir -p .claude/commands .vscode
cp -r _setup/claude/. .claude/
cp -r _setup/vscode/. .vscode/
echo "GLYPHFORGE setup done:"; ls .claude/commands
echo "Now run: claude   and type  /kickoff"
