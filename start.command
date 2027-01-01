#!/bin/zsh
# Double-click to start. Starting twice just opens the running app.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22.19.0 以上をインストールしてください。"
  read "?Enter キーで閉じます…"
  exit 1
fi
node scripts/launch.mjs || read "?起動できませんでした。Enter キーで閉じます…"
