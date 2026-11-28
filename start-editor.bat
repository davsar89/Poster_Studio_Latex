@echo off
rem Poster Studio launcher: installs dependencies on first run, builds the UI, starts the
rem local server and opens the editor in your browser. Close this window to stop it.
cd /d "%~dp0"
if "%PORT%"=="" set PORT=5174
where node >nul 2>nul || (echo Node.js is required: https://nodejs.org/ & pause & exit /b 1)
node -e "if (Number(process.versions.node.split('.')[0]) < 22) { console.error('Node.js 22 or newer is required.'); process.exit(1); }" || (pause & exit /b 1)
if not exist node_modules (
  echo Installing dependencies, this happens only once...
  call npm ci || (pause & exit /b 1)
)
echo Building the editor...
call npm run build || (pause & exit /b 1)
start "" http://127.0.0.1:%PORT%
call npm run start -w server
pause
