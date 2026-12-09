// K.0, READ-ONLY. Shows what GENERIC rules (no item name lists) find in the live Data Dragon item list, so the rules of step K.1 are checked on real data.
// Usage (repo root, PowerShell):   node scripts/check-items.mjs > items-report.txt        then paste items-report.txt in the chat
//   node scripts/check-items.mjs --item "Muramana"     prints the raw Data Dragon entry of one item (name match, case-insensitive)
//   node scripts/check-items.mjs --file item.json      reads a saved item.json instead of downloading it
//   node --experimental-strip-types scripts/check-items.mjs --facts    prints the raw from / into / gold fields of the items the rules got wrong (K.1c)
//   node --experimental-strip-types scripts/check-items.mjs --rules    runs the REAL K.1 rules (services/api/src/itemRules.ts) on the live list and prints what they find
// Names below appear ONLY as a comparison ("does the rule find the one I know?"); the rules themselves never use a name.
import { readFileSync } from "node:fs";

const arg = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : undefined; };
let data, version = "(file)";
if (arg("--file")) data = JSON.parse(readFileSync(arg("--file"), "utf8")).data;
else {
  const base = "https://ddragon.leagueoflegends.com";
  version = (await (await fetch(`${base}/api/versions.json`)).json())[0];
  data = (await (await fetch(`${base}/cdn/${version}/data/en_US/item.json`)).json()).data;
}
const all = Object.entries(data).map(([id, i]) => ({ id: String(id), ...i }));
const byId = new Map(all.map((i) => [i.id, i]));
const nm = (id) => byId.get(String(id))?.name ?? `#${id}`;
const total = (i) => i.gold?.total ?? 0, base = (i) => i.gold?.base ?? 0;
const sr = (i) => i.maps?.["11"] === true;                       // Summoner's Rift
const buyable = (i) => i.gold?.purchasable !== false;
const list = (title, items, show = (i) => i.name) => { console.log(`\n== ${title} (${items.length})`); console.log(items.map(show).join("; ") || "(none)"); };

if (arg("--item")) {
  const q = arg("--item").toLowerCase(), hits = all.filter((i) => i.name.toLowerCase().includes(q));
  for (const i of hits) console.log(JSON.stringify({ ...i, description: (i.description ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 300) }, null, 1));
  if (!hits.length) console.log("no item with that name");
  process.exit(0);
}

// K.1c: compact raw facts of the items the rules got wrong, to see which Data Dragon fields link an upgrade form (Muramana) to its base.
//   node --experimental-strip-types scripts/check-items.mjs --facts | Out-File -Encoding utf8 facts-report.txt      (or --facts "Name1,Name2")
if (process.argv.includes("--facts")) {
  const given = arg("--facts"), qs = (given && !given.startsWith("--") ? given : "Muramana,Manamune,Seraph,Archangel,Fimbulwinter,Winter's Approach,Diadem,Whispering,Gargoyle").split(",").map((q) => q.trim().toLowerCase());
  const names = (xs) => (xs ?? []).map((x) => `${nm(x)}#${x}`).join(" + ") || "-";
  console.log(`Raw facts, Data Dragon ${version}: id name | total base purchasable | Rift | from | into | tags`);
  for (const i of all.filter((x) => qs.some((q) => x.name.toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name) || Number(a.id) - Number(b.id)))
    console.log(`${i.id} ${i.name} | ${total(i)} ${base(i)} ${buyable(i)} | ${sr(i) ? "Rift" : "not Rift"} | from: ${names(i.from)} | into: ${names(i.into)} | ${(i.tags ?? []).join(",")}`);
  process.exit(0);
}

if (process.argv.includes("--rules")) {
  const { buildItemRules } = await import("../services/api/src/itemRules.ts");
  const map = new Map(all.map((i) => [Number(i.id), { name: i.name, total: total(i), base: base(i), from: (i.from ?? []).map(Number), into: (i.into ?? []).map(Number), tags: i.tags ?? [], purchasable: buyable(i) }]));
  const R = buildItemRules(map), name = (id) => map.get(id)?.name ?? `#${id}`, uniq = (xs) => [...new Set(xs)];
  const ids = [...map.keys()];
  console.log(`K.1 rules on Data Dragon ${version} (${map.size} items, all maps, like the backend loader)`);
  const onMap = new Set(all.filter(sr).map((i) => Number(i.id)));   // only the PRINTED lists are limited to Summoner's Rift; the rules see everything
  list("legendary (one entry per name)", ids.filter((id) => onMap.has(id) && R.isLegendary(id)).map(name).filter((n, i, a) => a.indexOf(n) === i), (n) => n);
  list("upgrade forms folded into their base (any map; the id after the name)", ids.filter((id) => R.canonical(id) !== id), (id) => `${name(id)} #${id}${onMap.has(id) ? "" : " (not Rift)"} -> ${name(R.canonical(id))}`);
  list("quest items", ids.filter((id) => R.isQuestItem(id)), (id) => `${name(id)} #${id}${onMap.has(id) ? "" : " (not Rift)"}`);
  list("boots (tier 2, tier 3 folded)", uniq(ids.filter((id) => onMap.has(id) && R.isBoots(id)).map((id) => R.canonical(id))), name);
  for (const q of ["Muramana", "Seraph", "Fimbulwinter", "Diadem", "Whispering", "Gargoyle"]) list(`where is "${q}"?`, ids.filter((id) => name(id).includes(q)), (id) => `${name(id)} #${id} ${onMap.has(id) ? "Rift" : "not Rift"} legendary:${R.isLegendary(id)} folds to ${name(R.canonical(id))}`);
  const sample = ["Trinity Force", "Manamune", "Lich Bane", "Overlord's Bloodmail", "Ionian Boots of Lucidity", "Dream Maker", "Endless Hunger"];
  console.log("\n== direct components of samples");
  for (const n of sample) { const id = ids.find((x) => name(x) === n && R.isLegendary(x)) ?? ids.find((x) => name(x) === n); console.log(`${n}: ${id === undefined ? "not found" : R.components(id).map((c) => name(c.id) + (c.count > 1 ? ` x${c.count}` : "")).join(" + ") || "(none)"}`); }
  process.exit(0);
}

console.log(`Data Dragon ${version}: ${all.length} items, ${all.filter(sr).length} on Summoner's Rift`);
console.log("fields seen on items:", [...new Set(all.flatMap((i) => Object.keys(i)))].sort().join(", "));
console.log("tags seen:", [...new Set(all.flatMap((i) => i.tags ?? []))].sort().join(", "));

const rift = all.filter((i) => sr(i) && buyable(i));
const isBoots = (i) => !!i.tags?.includes("Boots") || !!i.from?.includes("1001") || i.id === "1001";

// 1. Transform items: B is built from exactly ONE item A and costs nothing extra (B total == A total): B is the "upgraded form" of A.
const onRift = all.filter(sr);   // transform forms (Muramana) are NOT purchasable, so they are looked for among ALL Rift items
const transforms = onRift.filter((b) => b.from?.length === 1 && byId.get(b.from[0]) && total(b) === total(byId.get(b.from[0])) && total(b) > 0);
list("1. transform pairs (shown as the BASE form, first name)", transforms, (b) => `${nm(b.from[0])} -> ${b.name}`);
const near = onRift.filter((b) => b.from?.length === 1 && byId.get(b.from[0]) && !transforms.includes(b) && total(byId.get(b.from[0])) > 1500 && total(b) - total(byId.get(b.from[0])) <= 400);
list("1b. NEAR misses (built from one finished item for a small price: upgrades or not?)", near, (b) => `${nm(b.from[0])} (${total(byId.get(b.from[0]))}) -> ${b.name} (${total(b)}, base ${base(b)})`);

// 2. Legendary (finished) items: no `into` (or only transform / boots targets), total >= 2000, not boots.
const tfBases = new Set(transforms.map((b) => b.from[0]));
const legendary = rift.filter((i) => !isBoots(i) && total(i) >= 2000 && (!i.into?.length || tfBases.has(i.id)) && !transforms.includes(i));
list("2. legendary items with the transform forms folded into their base", legendary);
const unsure = rift.filter((i) => !isBoots(i) && total(i) >= 2000 && i.into?.length && !tfBases.has(i.id));
list("2b. total >= 2000 but they BUILD INTO something (upgrade chains: are they finished?)", unsure, (i) => `${i.name} -> ${i.into.map(nm).join(", ")}`);
const cheap = rift.filter((i) => !isBoots(i) && total(i) > 1200 && total(i) < 2000 && !i.into?.length);
list("2c. finished-looking items under 2000 gold (support or special items?)", cheap, (i) => `${i.name} (${total(i)}) tags:${(i.tags ?? []).join("/")}`);

// 3. Boots: tier 1 (the base), tier 2 (from the base), tier 3 / quest boots (built from a tier 2 boots or not purchasable).
const boots = all.filter((i) => sr(i) && isBoots(i));
list("3a. boots by recipe", boots, (i) => `${i.name} [from: ${(i.from ?? []).map(nm).join("+") || "-"}] total ${total(i)} depth ${i.depth ?? "?"} buyable ${buyable(i)}`);
const tier3 = boots.filter((i) => i.from?.some((f) => isBoots(byId.get(f) ?? {}) && f !== "1001"));
list("3b. boots built FROM another boots that is not the base (tier 3 / quest boots)", tier3, (i) => `${i.name} <- ${i.from.map(nm).join("+")}`);

// 4. Support quest items: raw fields of the ones the owner knows, so we can see which field finds them (rule must be generic, new ones appear).
const known = ["Zaz'Zak's Realmspike", "Celestial Opposition", "Dream Maker", "Solstice Sleigh", "Bloodsong", "World Atlas"];
console.log("\n== 4. support quest items, raw fields (comparison only)");
for (const n of known) {
  const i = all.find((x) => x.name === n); if (!i) { console.log(`${n}: NOT in this Data Dragon`); continue; }
  console.log(`${i.name}: from [${(i.from ?? []).map(nm).join(", ")}] into [${(i.into ?? []).map(nm).join(", ")}] total ${total(i)} base ${base(i)} depth ${i.depth ?? "?"} tags ${(i.tags ?? []).join("/")} buyable ${buyable(i)} requiredAlly ${i.requiredAlly ?? "-"} consumed ${!!i.consumed} specialRecipe ${i.specialRecipe ?? "-"} stats ${Object.keys(i.stats ?? {}).length ? "yes" : "none"}`);
}
const quest = all.filter((i) => sr(i) && /quest/i.test(i.description ?? "") );
list("4b. items whose description mentions a quest", quest, (i) => `${i.name} (${total(i)}) from ${(i.from ?? []).map(nm).join("+") || "-"}`);

// 5. Starters, consumables, trinkets, free items (what the start set and the "ignore" lists need).
for (const t of ["Lane", "Jungle", "Consumable", "Trinket", "Vision"]) list(`5. tag ${t} (Summoner's Rift, buyable)`, rift.filter((i) => i.tags?.includes(t)), (i) => `${i.name} (${total(i)})`);
list("5b. cheap items, no tag above (<= 500 gold, not boots)", rift.filter((i) => total(i) <= 500 && !isBoots(i) && !["Lane", "Jungle", "Consumable", "Trinket", "Vision"].some((t) => i.tags?.includes(t))), (i) => `${i.name} (${total(i)}) tags:${(i.tags ?? []).join("/")}`);

// 6. Components: how many items have direct components that are themselves built from others ("epic") vs basic.
const withEpic = legendary.filter((i) => (i.from ?? []).some((f) => byId.get(f)?.from?.length));
console.log(`\n== 6. direct components: ${legendary.length} legendary items, ${withEpic.length} have at least one epic component; sample: ${legendary.slice(0, 3).map((i) => `${i.name} = ${(i.from ?? []).map(nm).join(" + ")}`).join(" | ")}`);
