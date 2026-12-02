// One-off repair after the timeline player-mapping fix (deploy the fix FIRST, then run this).
// Wipes the timeline-derived columns (skills, start, buys, lane) that were attached to the wrong players, and marks those games "not fetched"
// so the collector's backfill downloads them again, newest first, at its normal low priority. Nothing else is touched.
// Usage (stop the API first so nothing writes meanwhile):
//   docker compose stop api && docker compose run --rm api node scripts/reset-timelines.mjs --yes && docker compose up -d
// Without --yes it only prints what it would do. Make a backup first (scripts/backup-db.sh).
import { createRequire } from "node:module";
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
const db = new DatabaseSync(process.env.DB_PATH ?? "apex.db");
const n = (sql) => db.prepare(sql).get().n;
const games = n("SELECT COUNT(*) n FROM matches WHERE tl_state = 1"), players = n("SELECT COUNT(*) n FROM participants WHERE skills IS NOT NULL OR start IS NOT NULL OR buys IS NOT NULL OR lane IS NOT NULL");
console.log(`${games} games will be fetched again; ${players} players lose their timeline columns until then.`);
if (!process.argv.includes("--yes")) { console.log("Dry run. Add --yes to do it."); process.exit(0); }
db.exec("BEGIN");
try { db.exec("UPDATE participants SET skills = NULL, start = NULL, buys = NULL, lane = NULL"); db.exec("UPDATE matches SET tl_state = NULL WHERE tl_state = 1"); db.exec("COMMIT"); }
catch (e) { db.exec("ROLLBACK"); throw e; }
console.log("Done. Start the API again; the backfill refills the timeline data (progress: the collector status in Settings).");
