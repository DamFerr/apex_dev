// Read-only check: does the running server still show a transformed item (Muramana, Seraph's Embrace, Fimbulwinter) or a mixed order?
// Usage (any machine, no key needed):  node scripts/check-builds.mjs Ezreal [backendUrl]
// Default backend: https://apex-api.damferr.online. Local server: node scripts/check-builds.mjs Ezreal http://localhost:8787
// Prints (1) the Data Dragon entries of the transform items, as Data Dragon really lists them (ids, price, ingredients), and
// (2) the build order of the overall build and of every build variant, flagging any transformed item that is still listed.
const champ = process.argv[2]; if (!champ) { console.error("Usage: node scripts/check-builds.mjs <ChampionId, e.g. Ezreal> [backendUrl]"); process.exit(1); }
const backend = (process.argv[3] ?? process.env.APEX_BACKEND_URL ?? "https://apex-api.damferr.online").replace(/\/$/, "");
const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} -> ${r.status}`); return r.json(); };
const v = (await get("https://ddragon.leagueoflegends.com/api/versions.json"))[0];
const dd = (await get(`https://ddragon.leagueoflegends.com/cdn/${v}/data/en_US/item.json`)).data;
// Every finished-price item the shop does not sell (that is what a transformed item is), with the raw fields the server's detection reads. No name list.
const unsold = Object.entries(dd).filter(([id, i]) => id.length <= 4 && i.gold.total >= 2000 && (i.inStore === false || i.gold.purchasable === false));
console.log(`Data Dragon ${v}: items of 2000+ gold not sold in the shop (id | name | gold | from | specialRecipe)`);
for (const [id, i] of unsold) console.log(`  ${id} | ${i.name} | ${i.gold.total} | [${(i.from ?? []).join(",")}] | ${i.specialRecipe ?? "-"}`);
const TRANSFORMED = new Set(unsold.map(([, i]) => i.name));
console.log("");

const show = (label, order) => {
  const names = (order?.items ?? []).map((i) => i.name), bad = names.filter((n) => TRANSFORMED.has(n));
  console.log(`${label.padEnd(28)} ${names.join("  >  ") || "(no order)"}${bad.length ? `   <-- STILL LISTS ${bad.join(", ")}` : ""}`);
  return bad.length;
};
const b = await get(`${backend}/v1/champions/${encodeURIComponent(champ)}/build`);
console.log(`${backend}  ${champ}: ${b.games} games, ${b.timelineGames} with a timeline`);
let bad = show("Overall build order", b.buildOrder ?? b.corePath);
for (const x of b.variants ?? []) bad += show(`Build "${x.label}" (${x.games})`, x.build.buildOrder ?? x.build.corePath);
const blocks = [b, ...(b.variants ?? []).map((x) => x.build)].flatMap((x) => x.itemBlocks.flatMap((k) => k.items.map((i) => i.name)));
const leaked = [...new Set(blocks.filter((n) => TRANSFORMED.has(n)))];
if (leaked.length) { bad++; console.log(`Item blocks still list: ${leaked.join(", ")}`); }
console.log(bad ? "\nRESULT: items the shop does not sell are still shown. Either the server runs the old code (rebuild: docker compose up -d --build) or the data differs from what the fix expects: paste this output." : "\nRESULT: OK, only items the shop sells are listed.");
process.exit(bad ? 2 : 0);
