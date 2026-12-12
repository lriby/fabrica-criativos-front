#!/bin/bash
# Desliga a Fábrica de criativos.
PID_ARQ="$HOME/Documents/Fábrica de Criativos/.pid"
[ -f "$PID_ARQ" ] && kill "$(cat "$PID_ARQ")" 2>/dev/null && rm -f "$PID_ARQ" && echo "Fábrica desligada." || echo "A fábrica já estava desligada."
