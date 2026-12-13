#!/usr/bin/env bash
# Deploy automático do "Bichos Competem" (https://www.rssc.com.br/bichos_competem/)
#
# O clone do repositório É a pasta do site. Roda via cron a cada minuto e só
# atualiza quando há commit novo no GitHub:
#   * * * * * /usr/bin/bash /mnt/webapps/rs/bichos_competem/deploy/auto-deploy.sh

set -euo pipefail

DIR="/mnt/webapps/rs/bichos_competem"
BRANCH="main"
LOG_FILE="$DIR/deploy/deploy.log"
LOCK_FILE="/tmp/bichos_competem-deploy.lock"

export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$LOG_FILE"; }

# Evita duas execuções simultâneas
exec 9>"$LOCK_FILE"
flock -n 9 || exit 0

cd "$DIR"

git fetch --quiet origin "$BRANCH"
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse "origin/$BRANCH")

[[ "$LOCAL" == "$REMOTE" ]] && exit 0

log "Deploy: ${LOCAL:0:7} -> ${REMOTE:0:7}"
git reset --hard --quiet "origin/$BRANCH"
log "OK: $(git log -1 --format='%h %s')"
