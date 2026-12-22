@echo off
chcp 65001 >nul
setlocal
set "POP_STUDIO_ROOT=%~dp0"
cd /d "%POP_STUDIO_ROOT%"

if not exist "node_modules" (
  call "%POP_STUDIO_ROOT%SETUP.cmd"
  if errorlevel 1 exit /b 1
)
if not exist "dist\index.html" (
  call "%POP_STUDIO_ROOT%SETUP.cmd"
  if errorlevel 1 exit /b 1
)
if not exist "dist-server\server\index.js" (
  call "%POP_STUDIO_ROOT%SETUP.cmd"
  if errorlevel 1 exit /b 1
)

if not exist ".runtime" mkdir ".runtime"
if "%POP_STUDIO_PORT%"=="" set "POP_STUDIO_PORT=4577"

set "NO_WINDOW=0"
if /I "%~1"=="--no-window" set "NO_WINDOW=1"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$root = $env:POP_STUDIO_ROOT.TrimEnd('\');" ^
  "$port = [int]$env:POP_STUDIO_PORT;" ^
  "$runtimeFile = Join-Path $root '.runtime\studio-runtime.json';" ^
  "$baseUrl = 'http://127.0.0.1:' + $port;" ^
  "$healthUrl = $baseUrl + '/api/v1/system/health';" ^
  "$serverUp = $false;" ^
  "try { $r = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2; if ($r.status -eq 'healthy') { $serverUp = $true } } catch {};" ^
  "if (-not $serverUp) {" ^
  "  $logOut = Join-Path $root '.runtime\server.out.log';" ^
  "  $logErr = Join-Path $root '.runtime\server.err.log';" ^
  "  $env:POP_STUDIO_PORT = [string]$port;" ^
  "  Start-Process -FilePath 'node.exe' -ArgumentList '--no-warnings=ExperimentalWarning','dist-server\server\index.js' -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $logOut -RedirectStandardError $logErr | Out-Null;" ^
  "  for ($i = 0; $i -lt 50; $i++) {" ^
  "    Start-Sleep -Milliseconds 250;" ^
  "    try { $r = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2; if ($r.status -eq 'healthy') { $serverUp = $true; break } } catch {}" ^
  "  };" ^
  "  if (-not $serverUp) { Write-Error ('Server failed to start on ' + $baseUrl); exit 1 }" ^
  "};" ^
  "if ($env:NO_WINDOW -eq '0') {" ^
  "  $candidates = @('C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe','C:\Program Files\Microsoft\Edge\Application\msedge.exe','C:\Program Files\Google\Chrome\Application\chrome.exe');" ^
  "  $browser = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1;" ^
  "  if ($browser) {" ^
  "    $profileDir = Join-Path $root '.runtime\window-profile';" ^
  "    $win = Start-Process -FilePath $browser -ArgumentList ('--app=' + $baseUrl),('--user-data-dir=' + $profileDir),'--window-size=1440,900','--no-first-run' -PassThru;" ^
  "    $state = @{};" ^
  "    if (Test-Path $runtimeFile) { try { $obj = Get-Content $runtimeFile -Raw | ConvertFrom-Json; foreach ($p in $obj.PSObject.Properties) { $state[$p.Name] = $p.Value } } catch {} };" ^
  "    $state['windowPid'] = $win.Id;" ^
  "    $state | ConvertTo-Json | Set-Content -Path $runtimeFile -Encoding UTF8;" ^
  "  } else {" ^
  "    Start-Process $baseUrl;" ^
  "  }" ^
  "};" ^
  "Write-Output ('[POP AI GAME STUDIO] Ready at ' + $baseUrl)"

if errorlevel 1 exit /b 1
exit /b 0
