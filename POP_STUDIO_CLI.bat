@echo off
setlocal
cd /d "%~dp0"
if not exist "dist-server\server\index.js" (
  call npm.cmd run build:server >nul 2>&1
)
node --no-warnings=ExperimentalWarning "%~dp0scripts\pop-studio-cli.mjs" %*
exit /b %ERRORLEVEL%
