/** Static game data from Data Dragon, loaded once per run. */
export type Champs = Map<number, { id: string; name: string; tags?: string[] }>;
/** Data Dragon id of the base Boots item. Every tier 2 and tier 3 boots is built from it, so this catches boots whose tags are missing or changed. */
const BASE_BOOTS = "1001";
/** Stat names of an item's stat block (as Data Dragon writes them) mapped to short keys. Unknown lines are ignored. */
const STAT_KEYS: Record<string, string> = { "attack damage": "ad", "ability power": "ap", armor: "armor", "magic resist": "mr", health: "hp", "attack speed": "as", "critical strike chance": "crit",
  lethality: "leth", "heal and shield power": "hsp", "armor penetration": "arpen", "magic penetration": "mpen" };
/**
 * What an item gives, read from its Data Dragon description: the stat block (`<stats>55 Attack Damage<br>...</stats>`) as short keys, plus
 * "onhit" when the text mentions on-hit effects and "active" when the item has an active or aura. Tags alone cannot tell Lethality or
 * Heal and Shield Power from other stats, which is why the text is read. Empty when there is no description.
 */
export function itemStats(description: string | undefined): string[] {
  if (!description) return [];
  const out = new Set<string>(), block = /<stats>([\s\S]*?)<\/stats>/i.exec(description)?.[1] ?? "";
  for (const line of block.split(/<br\s*\/?>/i)) {
    const text = line.replace(/<[^>]*>/g, "").replace(/^[+\d.,%\s]+/, "").trim().toLowerCase(), key = STAT_KEYS[text];
    if (key) out.add(key);
  }
  if (/on-?hit/i.test(description)) out.add("onhit");
  if (/<active>|<aura>|\bAura\b/i.test(description)) out.add("active");
  return [...out];
}
export interface DD { champs: Champs; items: Map<number, { name: string; total: number; hasUpgrade: boolean; boots?: boolean; tags?: string[]; stats?: string[]; transformOf?: number; from?: number[] }>; runes: Map<number, string> }

interface RawItem { gold: { total: number; purchasable?: boolean }; from?: string[]; into?: string[]; specialRecipe?: number; inStore?: boolean }
/**
 * Items that TRANSFORM into another item without a purchase (Manamune -> Muramana, Whispering Circlet -> Diadem of Songs ...), found from how Data Dragon
 * describes them, never by name. Returns transformed id -> base id. The base must have a finished-item price (2000+), so support quest items and boots never match.
 * Any one of these is enough:
 *  1. the item is not sold in the shop and its `specialRecipe` names the base;
 *  2. the item has exactly one ingredient (the base) and costs exactly as much (a real upgrade always adds a recipe cost);
 *  3. the base lists it in `into`, it is not sold in the shop and costs the same.
 */
export function transformPairs(data: Record<string, RawItem>): Map<number, number> {
  const out = new Map<number, number>();
  const unsold = (i: RawItem) => i.inStore === false || i.gold.purchasable === false;
  const add = (id: string, baseId: string) => { const base = data[baseId]; if (base && baseId !== id && base.gold.total >= 2000 && !out.has(Number(id))) out.set(Number(id), Number(baseId)); };
  for (const [id, i] of Object.entries(data)) {
    if (unsold(i) && i.specialRecipe) add(id, String(i.specialRecipe));
    if (i.from?.length === 1 && data[i.from[0]!]?.gold.total === i.gold.total) add(id, i.from[0]!);
  }
  for (const [baseId, base] of Object.entries(data)) for (const id of base.into ?? []) { const i = data[id]; if (i && unsold(i) && i.gold.total === base.gold.total) add(id, baseId); }
  return out;
}

export function ddLoader(fetchFn: typeof fetch = fetch): () => Promise<DD> {
  let p: Promise<DD> | null = null;
  const json = async <T>(url: string) => { const r = await fetchFn(url); if (!r.ok) throw new Error(`Data Dragon ${r.status}`); return (await r.json()) as T; };
  return () => (p ??= (async () => {
    const base = "https://ddragon.leagueoflegends.com", v = (await json<string[]>(`${base}/api/versions.json`))[0];
    const [ch, it, ru] = await Promise.all([
      json<{ data: Record<string, { id: string; key: string; name: string; tags: string[] }> }>(`${base}/cdn/${v}/data/en_US/champion.json`),
      json<{ data: Record<string, { name: string; gold: { total: number; purchasable?: boolean }; into?: string[]; from?: string[]; specialRecipe?: number; inStore?: boolean; tags?: string[]; description?: string }> }>(`${base}/cdn/${v}/data/en_US/item.json`),
      json<{ slots: { runes: { id: number; name: string }[] }[] }[]>(`${base}/cdn/${v}/data/en_US/runesReforged.json`),
    ]);
    const transforms = transformPairs(it.data);
    return {
      champs: new Map(Object.values(ch.data).map((c) => [Number(c.key), { id: c.id, name: c.name, tags: c.tags }] as const)),
      items: new Map(Object.entries(it.data).map(([id, i]) => [Number(id), { name: i.name, total: i.gold.total, hasUpgrade: !!i.into?.some((x) => !transforms.has(Number(x))), ...(transforms.has(Number(id)) ? { transformOf: transforms.get(Number(id)) } : {}), boots: !!i.tags?.includes("Boots") || !!i.from?.includes(BASE_BOOTS), tags: i.tags, stats: itemStats(i.description), ...(i.from?.length ? { from: i.from.map(Number) } : {}) }] as const)),
      runes: new Map(ru.flatMap((s) => s.slots.flatMap((sl) => sl.runes.map((r) => [r.id, r.name] as const)))),
    };
  })().catch((e) => { p = null; throw e; }));
}
