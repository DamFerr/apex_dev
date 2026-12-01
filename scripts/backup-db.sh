#!/usr/bin/env bash
# Daily backup of the Apex database on the server (see docs/DEPLOY.md, "Backups").
# Makes a consistent snapshot of /data/apex.db inside the api container (VACUUM INTO is safe while the collector writes),
# copies it out as a compressed file and keeps only the newest KEEP files. Run it from cron; it can also be run by hand.
set -euo pipefail
cd "$(dirname "$0")/.."                      # the apex_dev folder (where docker-compose.yml is)
DEST="${BACKUP_DIR:-$HOME/apex-backups}"     # where the copies go (on the server's disk)
KEEP="${KEEP:-7}"                            # how many to keep
STAMP="$(date -u +%Y%m%d-%H%M%S)"
SNAP="/data/backup-$STAMP.db"                # temporary file inside the container
mkdir -p "$DEST"

docker compose exec -T api node -e '
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(process.env.DB_PATH || "/data/apex.db");
  db.exec("PRAGMA busy_timeout = 30000");
  db.exec("VACUUM INTO \x27" + process.argv[1].replace(/\x27/g, "") + "\x27");
' "$SNAP"
docker compose cp "api:$SNAP" "$DEST/apex-$STAMP.db"
docker compose exec -T api rm -f "$SNAP"
gzip -f "$DEST/apex-$STAMP.db"

# Keep the newest $KEEP backups, delete the rest.
ls -1t "$DEST"/apex-*.db.gz | tail -n +"$((KEEP + 1))" | xargs -r rm -f --
echo "Backup ok: $DEST/apex-$STAMP.db.gz ($(du -h "$DEST/apex-$STAMP.db.gz" | cut -f1))"
