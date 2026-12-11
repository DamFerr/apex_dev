#!/usr/bin/env bash
# Daily backup of the Apex database on the server (see docs/DEPLOY.md, "Backups").
# Makes a consistent snapshot of /data/apex.db inside the api container (VACUUM INTO is safe while the collector writes),
# streams it out compressed and keeps only the newest KEEP files. Run it from cron; it can also be run by hand.
# Disk (S.7): needs about 1.5x the database size while it runs. It stops before starting if that would leave under 2 GB free,
# and removes its temporary files if it fails.
set -euo pipefail
cd "$(dirname "$0")/.."                      # the apex_dev folder (where docker-compose.yml is)
DEST="${BACKUP_DIR:-$HOME/apex-backups}"     # where the copies go (on the server's disk)
KEEP="${KEEP:-3}"                            # how many to keep
STAMP="$(date -u +%Y%m%d-%H%M%S)"
SNAP="/data/backup-$STAMP.db"                # temporary file inside the container
OUT="$DEST/apex-$STAMP.db.gz"
mkdir -p "$DEST"

# One backup at a time: the cleanup below would otherwise delete a running backup's snapshot.
exec 9>"$DEST/.lock"
flock -n 9 || { echo "Backup skipped: another one is running" >&2; exit 1; }

cleanup() {
  rm -f "$OUT.part"
  docker compose exec -T api rm -f "$SNAP" || true
}
trap cleanup EXIT

# Snapshots left in the volume by a run that was killed.
docker compose exec -T api sh -c 'rm -f /data/backup-*.db'

DB_KB="$(docker compose exec -T api node -e 'console.log(Math.ceil(require("fs").statSync(process.env.DB_PATH || "/data/apex.db").size / 1024))' | tr -d '\r')"
FREE_KB="$(df -Pk "$DEST" | awk 'NR==2 {print $4}')"
NEED_KB=$((DB_KB * 3 / 2 + 2 * 1024 * 1024))
if (( FREE_KB < NEED_KB )); then
  echo "Backup FAILED $STAMP: $((FREE_KB / 1024)) MB free, $((NEED_KB / 1024)) MB needed. Free some disk space." >&2
  exit 1
fi

docker compose exec -T api node -e '
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(process.env.DB_PATH || "/data/apex.db");
  db.exec("PRAGMA busy_timeout = 30000");
  db.exec("VACUUM INTO \x27" + process.argv[1].replace(/\x27/g, "") + "\x27");
' "$SNAP"
# Compressed on the way out, so there is never a second uncompressed copy on the disk.
docker compose exec -T api cat "$SNAP" | gzip > "$OUT.part"
gzip -t "$OUT.part"
mv "$OUT.part" "$OUT"

# Keep the newest $KEEP backups, delete the rest, and any uncompressed copy (old interrupted run, or one unpacked for a restore).
ls -1t "$DEST"/apex-*.db.gz | tail -n +"$((KEEP + 1))" | xargs -r rm -f --
rm -f "$DEST"/apex-*.db
echo "Backup ok: $OUT ($(du -h "$OUT" | cut -f1))"
