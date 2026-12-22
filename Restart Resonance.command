#!/bin/zsh -f
set -e
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
cd -- "${0:A:h}"
export HOST=127.0.0.1 PORT=4174 BREAK_SIGNAL_OPEN=1
listener() { lsof -nP -t -iTCP:$PORT -sTCP:LISTEN || true; }
old_pid=$(listener)
if [[ -n "$old_pid" ]]; then
  # Only restart Resonance in this checkout, never a different service.
  if [[ "$old_pid" == <-> ]] && lsof -a -p "$old_pid" -c node -d cwd -Fn | grep -Fxq "n$PWD" &&
      curl -fsS --max-time 2 "http://$HOST:$PORT/api/status" | grep -Eq '"rules":"(battlegrounds-v2|stocks-v[345])"' &&
      [[ "$(listener)" == "$old_pid" ]]; then
    echo "Restarting Resonance on port $PORT..."
    kill -TERM "$old_pid"
    for i in {1..50}; do
      [[ -z "$(listener)" ]] && break
      sleep 0.1
    done
  else
    echo "Port $PORT is busy. Leaving it alone and starting on another port."
    unset PORT
  fi
fi
echo "Keep this window open while playing."
exec node server.mjs
