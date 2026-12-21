@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1 || goto :missing
where npm.cmd >nul 2>&1 || goto :missing
node -e "if(process.versions.node.split('.')[0]!=='24')process.exit(1)" || goto :missing
call npm.cmd ci --no-fund --no-audit
if errorlevel 1 goto :fail
call npm.cmd run build
if errorlevel 1 goto :fail
echo Setup complete. Run LAUNCH.cmd.
if not defined POP_STUDIO_SETUP_TEST pause
exit /b 0
:missing
echo Install Node.js 24 with npm from https://nodejs.org/ then reopen this file.
if not defined POP_STUDIO_SETUP_TEST pause
exit /b 1
:fail
echo Setup failed. See terminal output.
if not defined POP_STUDIO_SETUP_TEST pause
exit /b 1
