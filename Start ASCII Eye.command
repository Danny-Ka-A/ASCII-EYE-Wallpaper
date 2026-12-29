#!/bin/bash
cd "$(dirname "$0")"
arch="$(uname -m)"
if [ "$arch" = "arm64" ]; then
  runtime="runtime-arm64"
else
  runtime="runtime-x64"
fi
bin="$runtime/Electron.app/Contents/MacOS/Electron"
if [ -x "$bin" ]; then
  exec "$bin" "$(pwd)"
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "Нужен Node.js: https://nodejs.org"
  exit 1
fi
if [ ! -x "node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" ]; then
  npm install
fi
npm start
