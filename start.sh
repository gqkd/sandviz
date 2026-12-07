#!/usr/bin/env bash
# Starts Sandviz on http://localhost:PORT (the microphone requires localhost or https).
cd "$(dirname "$0")"
PORT="${1:-8765}"
echo "Sandviz: open http://localhost:${PORT} in your browser (Ctrl+C to stop)"
# static server without caching (see serve.py): reloading the page always fetches the updated files
exec python3 serve.py "$PORT"
