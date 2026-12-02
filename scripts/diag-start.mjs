// Read-only diagnostic: what do the stored starting items of one champion in one role really look like?
// Usage (inside the api container):  node /tmp/diag-start.mjs Alistar SUPPORT        (champion = Data Dragon id, role = TOP|JUNGLE|MID|ADC|SUPPORT)
// Prints, for the most common start sets: item names, games, how many of those games finished a support upgrade, and how many carry Smite.
// That tells a real role from a mislabelled one. It only reads the database; item names come from Data Dragon (ids are shown if that is unreachable).
import { createRequire } from "node:module";
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
const [champion, role, path = process.env.DB_PATH ?? "apex.db"] = process.argv.slice(2);
if (!champion || !role) { console.error("Usage: node diag-start.mjs <Champion> <ROLE> [dbPath]"); process.exit(1); }
const names = new Map();
try {
  const v = (await (await fetch("https://ddragon.leagueoflegends.com/api/versions.json")).json())[0];
  const j = await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/en_US/item.json`)).json();
  for (const [id, it] of Object.entries(j.data)) names.set(Number(id), `${it.name}(${it.gold?.total ?? "?"}g)`);
  console.log(`Data Dragon ${v}`);
} catch { console.log("Data Dragon not reachable: showing ids only"); }
const nm = (id) => names.get(id) ?? String(id);
const UPGRADES = ["Zaz'Zak's Realmspike", "Celestial Opposition", "Dream Maker", "Solstice Sleigh", "Bloodsong"];
const isUp = (id) => UPGRADES.some((u) => (names.get(id) ?? "").startsWith(u));
const db = new DatabaseSync(path, { readOnly: true });
const rows = db.prepare("SELECT p.match_id, p.spell1, p.spell2, p.items, p.start, m.patch FROM participants p JOIN matches m ON m.id = p.match_id WHERE p.champion = ? AND p.role = ?").all(champion, role);
const withStart = rows.filter((r) => r.start && r.start !== "[]" && r.start !== "null");
console.log(`${champion} ${role}: ${rows.length} games, ${withStart.length} with a stored start list\n`);
const sets = new Map();
for (const r of withStart) {
  const ids = JSON.parse(r.start).sort((a, b) => a - b), k = ids.join(",");
  const s = sets.get(k) ?? { ids, n: 0, up: 0, smite: 0, ex: r.match_id }; s.n++;
  if (JSON.parse(r.items).some(isUp)) s.up++; if (r.spell1 === 11 || r.spell2 === 11) s.smite++; sets.set(k, s);
}
console.log("games | with support upgrade | with Smite | start set");
for (const s of [...sets.values()].sort((a, b) => b.n - a.n).slice(0, 14)) console.log(`${String(s.n).padStart(5)} | ${String(s.up).padStart(5)} | ${String(s.smite).padStart(5)} | ${s.ids.map(nm).join(" + ")}   e.g. ${s.ex}`);
