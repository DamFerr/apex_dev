// Read-only backtest of the draft model on your collected games (J.3), plus the weight fit that J.4 needs.
// Usage (PowerShell, repo root, on a COPY of the database, e.g. a backup from the server, see docs/DEPLOY.md > Backups):
//   pnpm --filter @apex/api exec tsx ../../scripts/backtest-draft.mjs C:\dev\backups\apex.db
//   --sweep (J.5): instead of the main report, try several pair shrinkage priors and minimum pair games (path first, then flags; about a minute)
//   optional: --last 150000 (newest N games, default 150000)  --patch 16.23  --bracket GOLD_PLUS
// It prints one report; paste it back into the chat. It never writes to the database and needs no Riot key.
import { createRequire } from "node:module";
import { runBacktest, runPriorSweep, formatReport, formatSweep } from "../packages/draft-engine/src/backtest.ts";
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");

const args = process.argv.slice(2), path = args.find((a) => !a.startsWith("--") && !/^\d/.test(a) && !args[args.indexOf(a) - 1]?.startsWith("--"));
if (!path) { console.error("Usage: tsx backtest-draft.mjs <apex.db> [--last N] [--patch X] [--bracket B]"); process.exit(1); }
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const last = Number(opt("last") ?? 150000), patch = opt("patch"), bracket = opt("bracket");

const db = new DatabaseSync(path, { readOnly: true });
const cond = ["m.duration >= 300"], params = [];                    // remakes carry no draft signal
if (patch) { cond.push("m.patch = ?"); params.push(patch); }
if (bracket) { cond.push("m.bracket = ?"); params.push(bracket); }
const rows = db.prepare(`SELECT m.id, m.ended_at, m.duration, p.team, p.champion, p.role, p.win, p.dmg_p, p.dmg_m, p.dmg_t, p.taken, p.cc FROM participants p JOIN matches m ON m.id = p.match_id
  WHERE p.role IS NOT NULL AND m.id IN (SELECT m.id FROM matches m WHERE ${cond.join(" AND ")} ORDER BY m.ended_at DESC LIMIT ?)`).all(...params, last);
const byMatch = new Map();
for (const r of rows) {
  const g = byMatch.get(r.id) ?? { id: r.id, endedAt: r.ended_at, duration: r.duration, players: [] };
  // Damage columns exist only on games collected after the composition work (older rows are NULL): those players carry no profile.
  const prof = r.dmg_p != null && r.dmg_m != null && r.dmg_t != null ? { dmgP: r.dmg_p, dmgM: r.dmg_m, dmgT: r.dmg_t, taken: r.taken ?? 0, cc: r.cc ?? 0 } : undefined;
  g.players.push({ team: r.team, champion: r.champion, role: r.role, win: !!r.win, ...(prof ? { prof } : {}) }); byMatch.set(r.id, g);
}
console.error(`Read ${rows.length} participant rows of ${byMatch.size} games (${rows.filter((r) => r.dmg_p != null).length} with damage data)${patch ? `, patch ${patch}` : ""}${bracket ? `, bracket ${bracket}` : ""}.`);
const games = [...byMatch.values()];
try { console.log(args.includes("--sweep") ? formatSweep(runPriorSweep(games)) : formatReport(runBacktest(games))); }
catch (e) { console.error(String(e.message ?? e)); process.exit(1); }
