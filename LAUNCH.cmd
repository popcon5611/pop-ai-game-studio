@echo off
setlocal
cd /d "%~dp0"
if not exist dist-server\server\index.js (echo Run SETUP.cmd first.& pause & exit /b 1)
node launch-studio.mjs
if not defined POP_STUDIO_SETUP_TEST pause
