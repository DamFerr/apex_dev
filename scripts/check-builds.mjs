// Read-only check: does the running server still show a transformed item (Muramana, Seraph's Embrace, Fimbulwinter) or a mixed order?
// Usage (any machine, no key needed):  node scripts/check-builds.mjs Ezreal [backendUrl]
// Default backend: https://apex-api.damferr.online. Local server: node scripts/check-builds.mjs Ezreal http://localhost:8787
// Prints (1) the Data Dragon entries of the transform items, as Data Dragon really lists them (ids, price, ingredients), and
// (2) the build order of the overall build and of every build variant, flagging any transformed item that is still listed.
const champ = process.argv[2]; if (!champ) { console.error("Usage: node scripts/check-builds.mjs <ChampionId, e.g. Ezreal> [backendUrl]"); process.exit(1); }
const backend = (process.argv[3] ?? process.env.APEX_BACKEND_URL ?? "https://apex-api.damferr.online").replace(/\/$/, "");
const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} -> ${r.status}`); return r.json(); };
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const TRANSFORMED = ["Muramana", "Seraph's Embrace", "Fimbulwinter"].map(norm), BASES = ["Manamune", "Archangel's Staff", "Winter's Approach"].map(norm);

const v = (await get("https://ddragon.leagueoflegends.com/api/versions.json"))[0];
const dd = (await get(`https://ddragon.leagueoflegends.com/cdn/${v}/data/en_US/item.json`)).data;
console.log(`Data Dragon ${v}: transform items as listed (id | name | total gold | from | into)`);
for (const [id, i] of Object.entries(dd)) if ([...TRANSFORMED, ...BASES].includes(norm(i.name)))
  console.log(`  ${id} | ${i.name} | ${i.gold.total} | [${(i.from ?? []).join(",")}] | [${(i.into ?? []).join(",")}]`);
const shape = Object.entries(dd).filter(([, i]) => i.from?.length === 1 && dd[i.from[0]] && dd[i.from[0]].gold.total >= 2000 && dd[i.from[0]].gold.total === i.gold.total).map(([id, i]) => `${i.name} (${id}) <- ${dd[i.from[0]].name}`);
console.log(`Items that transform by shape (one ingredient, same price): ${shape.join("; ") || "none"}\n`);

const show = (label, order) => {
  const names = (order?.items ?? []).map((i) => i.name), bad = names.filter((n) => TRANSFORMED.includes(norm(n)));
  console.log(`${label.padEnd(28)} ${names.join("  >  ") || "(no order)"}${bad.length ? `   <-- STILL LISTS ${bad.join(", ")}` : ""}`);
  return bad.length;
};
const b = await get(`${backend}/v1/champions/${encodeURIComponent(champ)}/build`);
console.log(`${backend}  ${champ}: ${b.games} games, ${b.timelineGames} with a timeline`);
let bad = show("Overall build order", b.buildOrder ?? b.corePath);
for (const x of b.variants ?? []) bad += show(`Build "${x.label}" (${x.games})`, x.build.buildOrder ?? x.build.corePath);
const blocks = [b, ...(b.variants ?? []).map((x) => x.build)].flatMap((x) => x.itemBlocks.flatMap((k) => k.items.map((i) => i.name)));
const leaked = [...new Set(blocks.filter((n) => TRANSFORMED.includes(norm(n))))];
if (leaked.length) { bad++; console.log(`Item blocks still list: ${leaked.join(", ")}`); }
console.log(bad ? "\nRESULT: transformed items are still shown. Either the server runs the old code (rebuild: docker compose up -d --build) or the data differs from what the fix expects: paste this output." : "\nRESULT: OK, every transformed item is shown as its base form.");
process.exit(bad ? 2 : 0);
