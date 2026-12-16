#!/usr/bin/env bash
# Inicia o CRM local: abre o túnel até a Evolution (se o painel.sh ainda não abriu) e lê a API key
# da VPS só para a memória do processo (nunca grava em arquivo). Ctrl+C fecha tudo.
# Configuração em crm/.local.env (fora do git), por exemplo:
#   VPS=usuario@1.2.3.4
#   EVOLUTION_INSTANCIA="Minha instância"
#   CRM_NOME=Ana
#   CRM_NEGOCIO="vende sites para clínicas"
set -euo pipefail
cd "$(dirname "$0")"
set -a; [ -f .local.env ] && . ./.local.env; set +a
: "${VPS:?Defina VPS=usuario@host em crm/.local.env}"
ssh-add -l >/dev/null 2>&1 || ssh-add ~/.ssh/id_ed25519

if ! (: </dev/tcp/127.0.0.1/18080) 2>/dev/null; then
  ssh -N -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes \
    -L 18080:127.0.0.1:8080 "$VPS" &
  trap "kill $! 2>/dev/null" EXIT
  for _ in $(seq 30); do (: </dev/tcp/127.0.0.1/18080) 2>/dev/null && break; sleep 0.5; done
fi

EVOLUTION_API_KEY="$(ssh -o BatchMode=yes "$VPS" 'grep ^AUTHENTICATION_API_KEY ~/apps/evolution-api/.env | cut -d= -f2-')"
export EVOLUTION_API_KEY
node server.js
