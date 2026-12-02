// Read-only diagnostic, part 2: does a stored start list belong to the player it is filed under?
// Usage (inside the api container):  node /tmp/diag-roles.mjs [matchId ...]
// 1. For every role: how many starts hold a jungle pet, a lane starter (Doran's ...) or nothing (potions/wards only). With correct data JUNGLE is almost all pets, SUPPORT almost none.
// 2. For each match id given: all ten players of the game with role, champion, spells, start and final items, so a start that sits on the wrong player is visible.
import { createRequire } from "node:module";
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
const path = process.env.DB_PATH ?? "apex.db", ids = process.argv.slice(2);
const v = (await (await fetch("https://ddragon.leagueoflegends.com/api/versions.json")).json())[0];
const dd = (await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/en_US/item.json`)).json()).data;
const name = (id) => dd[id]?.name ?? String(id);
const PETS = new Set(["Scorchclaw Pup", "Gustwalker Hatchling", "Mosstomper Seedling"]);
const kind = (id) => { const it = dd[id]; if (!it || !it.gold?.total || it.tags?.includes("Consumable") || it.tags?.includes("Trinket")) return "none"; return PETS.has(it.name) ? "pet" : "lane"; };
const db = new DatabaseSync(path, { readOnly: true });
const rows = db.prepare("SELECT role, start FROM participants WHERE start IS NOT NULL AND start NOT IN ('[]','null') AND role IS NOT NULL").all();
const tab = {};
for (const r of rows) { const ks = new Set(JSON.parse(r.start).map(kind)); const k = ks.has("pet") ? "pet" : ks.has("lane") ? "lane" : "none"; (tab[r.role] ??= { pet: 0, lane: 0, none: 0 })[k]++; }
console.log(`Data Dragon ${v}\nrole | starts | with pet | with lane starter | potions/wards only`);
for (const [role, t] of Object.entries(tab)) { const n = t.pet + t.lane + t.none, pc = (x) => `${Math.round((100 * x) / n)}%`; console.log(`${role.padEnd(8)}| ${String(n).padStart(6)} | ${pc(t.pet).padStart(4)} | ${pc(t.lane).padStart(4)} | ${pc(t.none).padStart(4)}`); }
for (const id of ids) {
  console.log(`\n${id}`);
  for (const p of db.prepare("SELECT team, role, champion, spell1, spell2, items, start FROM participants WHERE match_id = ? ORDER BY rowid").all(id))
    console.log(`  team ${p.team} ${String(p.role).padEnd(7)} ${p.champion.padEnd(12)} spells ${p.spell1}/${p.spell2}  start: ${(p.start ? JSON.parse(p.start) : []).map(name).join(" + ") || "-"}   final: ${JSON.parse(p.items).map(name).join(", ")}`);
}
