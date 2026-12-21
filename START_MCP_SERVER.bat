@echo off
setlocal
cd /d "%~dp0"
if not exist "dist-server\server\mcp\mcpStdioEntry.js" (
  call npm.cmd run build:server 1>&2
)
set "POP_STUDIO_ROOT_DIR=%~dp0"
if "%POP_STUDIO_STDIO_LOCAL%"=="" set "POP_STUDIO_STDIO_LOCAL=1"
node --no-warnings=ExperimentalWarning "%~dp0dist-server\server\mcp\mcpStdioEntry.js"
exit /b %ERRORLEVEL%
