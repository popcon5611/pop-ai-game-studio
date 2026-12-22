@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ================================================================
echo  POP AI GAME STUDIO v2.2.0 - First-Time Setup
echo ================================================================

where node.exe >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js 20+ from https://nodejs.org/
  exit /b 1
)

for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node"') do set "NODE_MAJOR=%%v"
if %NODE_MAJOR% LSS 20 (
  echo [ERROR] Node.js %NODE_MAJOR% detected. Please install Node.js 20+.
  exit /b 1
)

if "%npm_config_cache%"=="" (
  if not exist "%~dp0.cache\npm" mkdir "%~dp0.cache\npm"
  set "npm_config_cache=%~dp0.cache\npm"
)

echo [1/2] Installing dependencies...
if exist "package-lock.json" (
  call npm.cmd ci --no-audit --no-fund
  if errorlevel 1 (
    echo [WARN] npm ci failed, retrying with npm install...
    call npm.cmd install --no-audit --no-fund
    if errorlevel 1 exit /b 1
  )
) else (
  call npm.cmd install --no-audit --no-fund
  if errorlevel 1 exit /b 1
)

if not exist "dist\index.html" (
  echo [2/2] Building Studio - server, web, standalone 2D and 3D...
  call npm.cmd run build
  if errorlevel 1 exit /b 1
) else if not exist "dist-server\server\index.js" (
  echo [2/2] Building Studio server...
  call npm.cmd run build:server
  if errorlevel 1 exit /b 1
) else (
  echo [2/2] Pre-built dist/ and dist-server/ detected - ready to launch.
)

echo.
echo [OK] Setup complete! Run LAUNCH.cmd to start POP AI GAME STUDIO.
exit /b 0
