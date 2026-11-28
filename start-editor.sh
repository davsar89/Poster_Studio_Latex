#!/bin/sh
set -eu
cd "$(dirname "$0")"
command -v node >/dev/null 2>&1 || { echo 'Install Node.js 22 or newer from https://nodejs.org/ first.'; exit 1; }
node -e 'if (Number(process.versions.node.split(".")[0]) < 22) { console.error("Node.js 22 or newer is required."); process.exit(1); }'
if [ ! -d node_modules ]; then
  echo 'Installing dependencies (internet access required on first run)...'
  npm ci
fi
export PORT="${PORT:-5174}"
echo "After the build finishes, open http://127.0.0.1:$PORT in your browser."
echo 'Keep this terminal open while editing. Press Ctrl+C to stop.'
exec npm start
