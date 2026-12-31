#!/bin/zsh
set -e
cd "${0:A:h}/demo"
export PATH="/opt/homebrew/bin:$HOME/.local/bin:$PATH"
if [[ ! -f node_modules/three/build/three.module.min.js ]]; then
  npm ci --ignore-scripts --no-audit --no-fund
fi
exec python3 server.py --open
