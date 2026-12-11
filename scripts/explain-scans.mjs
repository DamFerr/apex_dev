// M.3 diagnostic: times the slow stats scans and prints SQLite's query plan for each. Read-only, no Riot key, never writes.
// Needs Node 22 (node:sqlite), so run it INSIDE the API container on the server (repo root of the server checkout):
//   docker compose cp scripts/explain-scans.mjs api:/tmp/explain-scans.mjs
//   docker compose exec api node /tmp/explain-scans.mjs /data/apex.db
// (or on a Windows copy of a backup with Node 22:  node scripts/explain-scans.mjs C:\dev\backups\apex.db)
// It scans like the real server does, so it takes as long as those scans take (possibly minutes). Paste the whole output back into the chat.
import { createRequire } from "node:module";
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
const path = process.argv[2];
if (!path) { console.error("Usage: node explain-scans.mjs <apex.db>"); process.exit(1); }
const db = new DatabaseSync(path, { readOnly: true });
const patches = db.prepare("SELECT patch FROM matches GROUP BY patch ORDER BY MAX(ended_at) DESC LIMIT 5").all().map((r) => r.patch);
const one = patches.slice(0, 1), inOne = "?", inAll = patches.map(() => "?").join(",");
const n = (t) => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
console.log("rows: matches", n("matches"), "participants", n("participants"), "bans", n("bans"), "| patches (newest first)", patches.join(","));
console.log("games on the newest patch:", db.prepare("SELECT COUNT(*) n FROM matches WHERE patch = ?").get(one[0]).n);
const pair = (same) => `SELECT a.champion x, b.champion y, COUNT(*) g, SUM(a.win) w FROM participants a JOIN participants b ON a.match_id = b.match_id AND a.champion < b.champion AND ${same ? "a.team = b.team" : "a.team <> b.team AND a.role IS NOT NULL AND a.role = b.role"} JOIN matches m ON m.id = a.match_id WHERE m.patch IN (${inOne}) GROUP BY a.champion, b.champion HAVING g >= 3`;
const queries = {
  "DRAFT: synergies (same-team pairs), newest patch": [pair(true), one],
  "DRAFT: matchups (same-lane pairs), newest patch": [pair(false), one],
  "DRAFT: roleMatchups, newest patch": [`SELECT a.champion x, b.champion y, a.role r, COUNT(*) g, SUM(a.win) w FROM participants a JOIN participants b ON a.match_id = b.match_id AND a.champion < b.champion AND a.team <> b.team AND a.role IS NOT NULL AND a.role = b.role JOIN matches m ON m.id = a.match_id WHERE m.patch IN (${inOne}) GROUP BY a.champion, b.champion, a.role HAVING g >= 3`, one],
  "DRAFT: compProfiles, newest patch": [`SELECT p.champion id, p.role role, COUNT(*) games, SUM(p.dmg_p) phys, SUM(p.dmg_m) magic, SUM(m.duration) seconds FROM participants p JOIN matches m ON m.id = p.match_id WHERE p.dmg_p IS NOT NULL AND m.patch IN (${inOne}) GROUP BY p.champion, p.role`, one],
  "CHAMPIONS: championRows, newest patch": [`SELECT p.champion, p.role, COUNT(*) games, SUM(p.win) wins FROM participants p JOIN matches m ON m.id = p.match_id WHERE m.patch IN (${inOne}) GROUP BY p.champion, p.role`, one],
  "PATCH TRENDS: championRowsByPatch, all kept patches": [`SELECT m.patch patch, p.champion champion, p.role role, COUNT(*) games, SUM(p.win) wins FROM participants p JOIN matches m ON m.id = p.match_id WHERE m.patch IN (${inAll}) GROUP BY m.patch, p.champion, p.role`, patches],
  "RADAR: radarReference MID, all ranks": ["SELECT COUNT(*) games, SUM(p.kills + p.assists) ka, SUM(p.deaths) d, SUM(p.cs) cs, SUM(p.damage) dmg, SUM(p.gold) gold, SUM(m.duration) secs FROM participants p JOIN matches m ON m.id = p.match_id WHERE p.role = ? AND p.kills IS NOT NULL AND m.duration >= 300", ["MID"]],
};
for (const [name, [sql, args]] of Object.entries(queries)) {
  console.log(`\n== ${name}`);
  for (const r of db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args)) console.log("  plan:", r.detail);
  const t = performance.now(); const rows = db.prepare(sql).all(...args); console.log(`  ${rows.length} result rows in ${((performance.now() - t) / 1000).toFixed(1)} s`);
}
