// M.3b diagnostic: times the slow stats scans and prints SQLite's query plan for each. Read-only, no Riot key.
// Usage (PowerShell, repo root, on a COPY of the database, e.g. a backup from the server, see docs/DEPLOY.md > Backups):
//   node scripts/explain-scans.mjs C:\dev\backups\apex.db
// Paste the whole output back into the chat.
import { createRequire } from "node:module";
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
const path = process.argv[2];
if (!path) { console.error("Usage: node explain-scans.mjs <apex.db>"); process.exit(1); }
const db = new DatabaseSync(path, { readOnly: true });
const patches = db.prepare("SELECT patch FROM matches GROUP BY patch ORDER BY MAX(ended_at) DESC LIMIT 3").all().map((r) => r.patch);
const inP = patches.map(() => "?").join(",");
console.log("rows: matches", db.prepare("SELECT COUNT(*) n FROM matches").get().n, "participants", db.prepare("SELECT COUNT(*) n FROM participants").get().n, "bans", db.prepare("SELECT COUNT(*) n FROM bans").get().n, "| patches", patches.join(","));
const queries = {
  "championRowsByPatch (patch trends)": [`SELECT m.patch patch, p.champion champion, p.role role, COUNT(*) games, SUM(p.win) wins FROM participants p JOIN matches m ON m.id = p.match_id WHERE m.patch IN (${inP}) GROUP BY m.patch, p.champion, p.role`, patches],
  "bansByPatch (patch trends)": [`SELECT m.patch patch, b.champion_key k, COUNT(*) n FROM bans b JOIN matches m ON m.id = b.match_id WHERE m.patch IN (${inP}) GROUP BY m.patch, b.champion_key`, patches],
  "radarReference MID, all ranks": ["SELECT COUNT(*) games, SUM(p.kills + p.assists) ka, SUM(p.deaths) d, SUM(p.cs) cs, SUM(p.damage) dmg, SUM(p.gold) gold, SUM(m.duration) secs FROM participants p JOIN matches m ON m.id = p.match_id WHERE p.role = ? AND p.kills IS NOT NULL AND m.duration >= 300", ["MID"]],
};
for (const [name, [sql, args]] of Object.entries(queries)) {
  console.log(`\n== ${name}`);
  for (const r of db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args)) console.log("  plan:", r.detail);
  const t = performance.now(); const rows = db.prepare(sql).all(...args); console.log(`  ${rows.length} result rows in ${((performance.now() - t) / 1000).toFixed(2)} s`);
}
