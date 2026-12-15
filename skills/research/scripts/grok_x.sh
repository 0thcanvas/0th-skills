#!/usr/bin/env bash
# Search public X through the signed-in Grok Build CLI. No API key.
# Usage: grok_x.sh "question" [max_turns]
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
exec python3 "$DIR/grok_x.py" "$@"
