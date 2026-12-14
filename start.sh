#!/usr/bin/env bash
# md-reader 启动器（macOS / Linux）
cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo "错误：没有检测到 Node.js，请先安装 Node.js 18+： https://nodejs.org/"
  exit 1
fi

PORT="${MD_READER_PORT:-4173}"
( sleep 1; (command -v open >/dev/null && open "http://127.0.0.1:$PORT/") || \
  (command -v xdg-open >/dev/null && xdg-open "http://127.0.0.1:$PORT/") ) ) &

exec node server.js "$@"
