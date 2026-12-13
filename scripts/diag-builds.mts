// Read-only diagnostic: why does a champion show (or not show) a certain build type?
// Usage (inside the api container, from /app):
//   pnpm --filter @apex/api exec tsx /app/scripts/diag-builds.mts Twitch ADC        (champion = Data Dragon id, role = TOP|JUNGLE|MID|ADC|SUPPORT|ALL)
// Filters like the app (all optional): --rank Emerald (that tier and above)  --patch 26.23  --region euw1  --db /path/apex.db
//   ... diag-builds.mts Twitch ADC --rank Emerald     also prints the share of every build name patch by patch.
// Prints: the games per role, the build types the API really shows, the name every full-core game gets BEFORE the "enough games" cut (with the cut line),
// the most played core item sets per name, and how many games have 2 or 3 AP items in their core at all (whatever the classifier calls them).
// It only reads the database. Item data comes from Data Dragon, like the API (needs internet).
import { createRequire } from "node:module";
import type { BuildRow } from "../services/api/src/build";
import { ints } from "../services/api/src/buildItems";
import { buildGroups, classifySignature, extractGame, itemKinds, MIN_BUILD_GAMES, MIN_BUILD_SHARE, MIN_COMPLETE_GAMES } from "../services/api/src/buildKinds";
import { buildTypes } from "../services/api/src/buildTypes";
import { ddLoader } from "../services/api/src/ddragon";
import { TIERS } from "../services/api/src/collector";
import { buildItemRules } from "../services/api/src/itemRules";
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");

const argv = process.argv.slice(2), flag = (n: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
const pos = argv.filter((a, i) => !a.startsWith("--") && !(i > 0 && argv[i - 1]!.startsWith("--")));
const [champion, role = "ALL"] = pos, path = flag("db") ?? process.env.DB_PATH ?? "apex.db";
if (!champion) { console.error("Usage: diag-builds.mts <Champion> <ROLE|ALL> [--rank Emerald] [--patch 26.23] [--region euw1] [--db path]"); process.exit(1); }
let brackets: string[] | undefined;
if (flag("rank")) { const i = TIERS.indexOf(flag("rank")!.replace("+", "").toUpperCase()); if (i < 0) { console.error(`Unknown rank. Known: ${TIERS.join(", ")}`); process.exit(1); } brackets = TIERS.slice(i); }
const where: string[] = [], args: (string | number)[] = [];
if (flag("patch")) { where.push("m.patch = ?"); args.push(flag("patch")!); }
if (flag("region")) { where.push("m.platform = ?"); args.push(flag("region")!.toLowerCase()); }
if (brackets) { where.push(`m.bracket IN (${brackets.map(() => "?").join(",")})`); args.push(...brackets); }
const pc = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "-");

const db = new DatabaseSync(path, { readOnly: true });
console.log(`Filters: patch ${flag("patch") ?? "all stored"}, rank ${brackets ? `${brackets[0]}+` : "all"}, region ${flag("region") ?? "all"}; the code in this container uses a build share of ${MIN_BUILD_SHARE * 100}% and ${MIN_BUILD_GAMES} games`);
console.log(`${champion}, games per role (these filters):`, db.prepare(`SELECT p.role, COUNT(*) n FROM participants p JOIN matches m ON m.id = p.match_id WHERE p.champion = ?${where.map((w) => ` AND ${w}`).join("")} GROUP BY p.role ORDER BY n DESC`).all(champion, ...args).map((r: { role: string; n: number }) => `${r.role} ${r.n}`).join(", "));
const rows = db.prepare(`SELECT p.keystone, p.perks, p.items, p.spell1, p.spell2, p.win, p.skills, p.start, p.buys, m.duration, m.patch FROM participants p JOIN matches m ON m.id = p.match_id WHERE p.champion = ?${role === "ALL" ? "" : " AND p.role = ?"}${where.map((w) => ` AND ${w}`).join("")}`).all(champion, ...(role === "ALL" ? [] : [role]), ...args) as (BuildRow & { patch: string })[];
console.log(`Looking at ${champion} ${role}: ${rows.length} games\n`);

const dd = await ddLoader()(), items = dd.items, nm = (id: number) => items.get(id)?.name ?? `#${id}`;
const rules = buildItemRules(items);

console.log("== Build types the API shows (same code as the app) ==");
for (const t of buildTypes(rows, items, rules)) console.log(`  ${t.label.padEnd(22)} ${String(t.rows.length).padStart(6)} games  ${pc(t.rows.length, rows.length)} of all`);

// Like the app (buildTypes.ts): ONLY games with a purchase timeline name the build types; the others only join a type afterwards, by the items they own.
const timedRows = rows.filter((r) => ints(r.buys).length);
console.log(`\nGames with a purchase timeline: ${timedRows.length} of ${rows.length} (${pc(timedRows.length, rows.length)}). Everything below counts those only.`);
const games = timedRows.map((r) => extractGame(r, items)).filter((g): g is NonNullable<typeof g> => !!g);
const full = games.filter((g) => g.core.length >= 3), fullMode = full.length >= MIN_COMPLETE_GAMES, used = fullMode ? full : games;
const need = fullMode ? Math.max(MIN_BUILD_GAMES, Math.ceil(used.length * MIN_BUILD_SHARE)) : 0;
console.log(`\n== Name of every timeline game before the cut (${used.length} ${fullMode ? "full-core" : "partial"} games; a build is kept with at least ${need || "a few"} games = ${need ? pc(need, used.length) : "?"}) ==`);
const byName = new Map<string, typeof used>();
for (const g of used) { const n = classifySignature(g, items); (byName.get(n) ?? byName.set(n, []).get(n)!).push(g); }
for (const [name, gs] of [...byName].sort((a, b) => b[1].length - a[1].length)) {
  const wins = gs.reduce((s, g) => s + g.win, 0);
  console.log(`  ${name.padEnd(22)} ${String(gs.length).padStart(6)} games  ${pc(gs.length, used.length).padStart(6)}  win ${pc(wins, gs.length)}  ${need && gs.length < need ? "<- under the cut line, NOT shown" : ""}`);
  const cores = new Map<string, number>(); for (const g of gs) { const k = g.core.map(nm).join(" > "); cores.set(k, (cores.get(k) ?? 0) + 1); }
  for (const [k, n] of [...cores].sort((a, b) => b[1] - a[1]).slice(0, 3)) console.log(`        ${String(n).padStart(5)}  ${k}`);
}

console.log("\n== AP items in the first three core items of those games, whatever the name ==");
const ap = used.map((g) => g.core.slice(0, 3).filter((id) => { const it = items.get(id); return !!it && itemKinds(it).ap; }).length);
for (const k of [1, 2, 3]) console.log(`  at least ${k} AP item${k > 1 ? "s" : ""}: ${ap.filter((n) => n >= k).length} games (${pc(ap.filter((n) => n >= k).length, used.length)})`);
console.log("\nAfter the noise rules the naming step keeps:", buildGroups(timedRows, items).map((g) => `${g.label} (${g.games.length})`).join(", ") || "nothing");

// Patch by patch: the share of every name among that patch's full-core timeline games, and whether it passes that sample's own cut line.
console.log("\n== Share per patch (timeline full-core games; * = would be shown on that patch alone) ==");
for (const pt of [...new Set(rows.map((r) => r.patch))].sort().reverse()) {
  const gs = timedRows.filter((r) => r.patch === pt).map((r) => extractGame(r, items)).filter((g): g is NonNullable<typeof g> => !!g && g.core.length >= 3);
  const names = new Map<string, number>(); for (const g of gs) { const n = classifySignature(g, items); names.set(n, (names.get(n) ?? 0) + 1); }
  const cut = Math.max(MIN_BUILD_GAMES, Math.ceil(gs.length * MIN_BUILD_SHARE));
  console.log(`  ${pt}  ${String(gs.length).padStart(5)} games  ` + ([...names].filter(([, n]) => n / gs.length >= 0.015).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${pc(n, gs.length)}${n >= cut ? "*" : ""}`).join(", ") || "-"));
}
