#!/usr/bin/env bash
# Documind Nexus – run locally on Mac (dev server + optional browser open)

set -e
cd "$(dirname "$0")"

echo "Documind Nexus – starting dev server..."
echo ""

if ! command -v node &>/dev/null; then
  echo "Node.js is required. Install from https://nodejs.org or: brew install node"
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Installing dependencies (npm install)..."
  npm install
fi

# Optional: open browser after a short delay (macOS)
( sleep 3 && open "http://localhost:3000" 2>/dev/null ) &

npm run dev
