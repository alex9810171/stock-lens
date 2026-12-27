@echo off
setlocal
cd /d "%~dp0"
rem Vite allows only one dev server per project, so open the site if it is already running
if "%~1"=="" (
  curl -s -m 5 http://localhost:5173/ | findstr /c:"<title>stock-lens</title>" >nul && (
    start "" http://localhost:5173/
    exit /b 0
  )
)
set /p NODE_VERSION=<.nvmrc
for %%I in ("%~dp0..\tools") do set "TOOLS=%%~fI"
set "NODE_DIR=%TOOLS%\node-v%NODE_VERSION%-win-x64"
if not exist "%NODE_DIR%\node.exe" (
  echo Node.js %NODE_VERSION% was not found in "%NODE_DIR%".
  echo See AGENTS.md for the setup steps.
  pause
  exit /b 1
)
set "PATH=%NODE_DIR%;%PATH%"
set "npm_config_cache=%TOOLS%\npm-cache"
set "npm_config_update_notifier=false"
set "NODE_COMPILE_CACHE=%TOOLS%\node-compile-cache"
if not exist node_modules call npm install
node scripts\sync-data.ts
if "%~1"=="" (
  node node_modules\vite\bin\vite.js --open
  if errorlevel 1 pause
) else (
  node node_modules\vite\bin\vite.js %*
)
