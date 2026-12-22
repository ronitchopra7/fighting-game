#!/bin/zsh -l
set -e
cd -- "$(dirname -- "$0")"
export BREAK_SIGNAL_OPEN=1
exec node server.mjs
