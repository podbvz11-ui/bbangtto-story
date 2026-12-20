@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "NODE=node"
if exist "%~dp0node.exe" set "NODE=%~dp0node.exe"
if exist update.cjs "%NODE%" update.cjs
"%NODE%" server.cjs --open
pause
