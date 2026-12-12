#!/bin/bash
# Liga a Fábrica de criativos do Front e abre no navegador.
# Atualizações: a própria tela confere o GitHub e pergunta se quer atualizar.
PASTA="$(cd "$(dirname "$0")" && pwd)"
DADOS="$HOME/Documents/Fábrica de Criativos"
PORTA=4317
mkdir -p "$DADOS"

command -v node >/dev/null || { echo "FALTA: Node.js (instale com: brew install node)"; exit 1; }
command -v claude >/dev/null || { echo "FALTA: Claude Code no Terminal (comando claude)"; exit 1; }
[ -d "/Applications/Google Chrome.app" ] || [ -d "$HOME/Applications/Google Chrome.app" ] || echo "AVISO: sem Google Chrome, o botão Baixar não funciona."

ligada() { curl -s -o /dev/null "http://127.0.0.1:$PORTA/api/modelos"; }

if ! ligada; then
  nohup node "$PASTA/servidor.mjs" >> "$DADOS/servidor.log" 2>&1 &
  for i in $(seq 1 20); do ligada && break; sleep 0.3; done
fi

if ligada; then
  open "http://localhost:$PORTA"
  echo "Fábrica aberta: http://localhost:$PORTA"
else
  echo "Não consegui ligar. Últimas linhas do registro:"; tail -5 "$DADOS/servidor.log"; exit 1
fi
