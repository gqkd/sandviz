#!/usr/bin/env bash
# Avvia Sandviz su http://localhost:PORT (il microfono richiede localhost o https).
cd "$(dirname "$0")"
PORT="${1:-8765}"
echo "Sandviz: apri http://localhost:${PORT} nel browser (Ctrl+C per fermare)"
# server statico senza cache (vedi serve.py): ricaricando la pagina arrivano sempre i file aggiornati
exec python3 serve.py "$PORT"
