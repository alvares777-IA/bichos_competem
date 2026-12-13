#!/usr/bin/env bash
# Deploy automático do "Bichos Competem" (https://www.rssc.com.br/bichos_competem/)
#
# Roda via cron a cada minuto. Só faz algo quando há commit novo no GitHub:
#   * * * * * /usr/bin/bash /home/producao/bichos_competem/deploy/auto-deploy.sh
#
# O jogo é estático: index.html + jogo.js (o bundle já vai commitado no repo).
# Ajuste as variáveis abaixo conforme o servidor.

set -euo pipefail

REPO_DIR="${REPO_DIR:-/home/producao/bichos_competem}"          # clone do repositório
WEB_DIR="${WEB_DIR:-/var/www/html/bichos_competem}"             # pasta servida em /bichos_competem/
BRANCH="${BRANCH:-main}"
BUILD="${BUILD:-0}"                                             # 1 = rodar "npm ci && npm run build" antes de publicar
LOG_FILE="${LOG_FILE:-$REPO_DIR/deploy/deploy.log}"
LOCK_FILE="/tmp/bichos_competem-deploy.lock"

# Arquivos publicados no site
ARQUIVOS=(index.html jogo.js)

export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$LOG_FILE"; }

# Evita duas execuções simultâneas (cron a cada minuto)
exec 9>"$LOCK_FILE"
flock -n 9 || exit 0

cd "$REPO_DIR"

git fetch --quiet origin "$BRANCH"
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse "origin/$BRANCH")

# Nada novo e site já publicado -> sai em silêncio
if [[ "$LOCAL" == "$REMOTE" && -f "$WEB_DIR/index.html" ]]; then
  exit 0
fi

log "Deploy: ${LOCAL:0:7} -> ${REMOTE:0:7}"

git reset --hard --quiet "origin/$BRANCH"

if [[ "$BUILD" == "1" ]]; then
  log "Gerando bundle (npm ci && npm run build)"
  npm ci --silent >> "$LOG_FILE" 2>&1
  npm run build --silent >> "$LOG_FILE" 2>&1
fi

mkdir -p "$WEB_DIR"
for f in "${ARQUIVOS[@]}"; do
  # cópia atômica: grava temporário e renomeia, evitando servir arquivo pela metade
  cp "$REPO_DIR/$f" "$WEB_DIR/.$f.tmp"
  mv -f "$WEB_DIR/.$f.tmp" "$WEB_DIR/$f"
done

log "OK: publicado $(git log -1 --format='%h %s')"
