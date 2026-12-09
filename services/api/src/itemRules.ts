/**
 * K.1: item rules, pure. Every rule is derived from Data Dragon FIELDS (recipe, gold, tags), never from item names, so a new item or a reworked
 * one is classified by itself. Checked on the real item list with `scripts/check-items.mjs` (Data Dragon 16.24.1, Dec 9 2026).
 *
 * Words used here:
 *  - legendary: a finished, assembled item (not boots, consumable, trinket or component) at the top of its recipe tree;
 *  - upgrade form: an item built from exactly ONE finished item, alone (or, when Data Dragon gives it no recipe, an orphan found by shape, see K.1c below) (Muramana from Manamune, Diadem of Songs from Whispering Circlet, tier 3 boots from tier 2
 *    boots). It is the same slot of the build, so it is SHOWN AND COUNTED AS ITS BASE FORM (`canonical`). Upgrades are NOT purchasable, so rules never filter by `purchasable`;
 *  - quest item: one of SEVERAL forms of the same unfinished base (the five support quest items are all built from Bounty of Worlds): a choice the player makes, shown as it is.
 */

export interface ItemData {
  name: string; total: number;
  /** Gold of the recipe step itself (`gold.base`): 0 = a free upgrade, nothing is bought. */
  base?: number;
  from?: number[]; into?: number[]; tags?: string[]; purchasable?: boolean;
}
export interface Component { id: number; count: number }
export interface ItemRules {
  /** The base form of an upgrade form (transitively); every other id comes back unchanged. */
  canonical(id: number): number;
  isLegendary(id: number): boolean;
  /** Boots a player ends the game with (tier 2 and up; the base Boots and the free rune boots are not). Tier 3 upgrade forms are folded into tier 2 by `canonical`. */
  isBoots(id: number): boolean;
  isQuestItem(id: number): boolean;
  /** Any stage of the support quest line: the bought item, its free stages and the quest items. */
  isQuestLine(id: number): boolean;
  /** The one bought item the support quest line starts from (World Atlas); null when the list has none. */
  questStarter: number | null;
  isConsumable(id: number): boolean;
  isTrinket(id: number): boolean;
  /** The components directly under an item (one level, with counts: Overlord's Bloodmail needs two Tunnelers). None for a free upgrade and for items nobody buys by recipe. */
  components(id: number): Component[];
}

/** A finished item costs at least this much (Mejai's Soulstealer, 1500, is the cheapest one in the real data; the dearest non-finished item without upgrades, Guardian's, costs 950). */
export const LEGENDARY_MIN_GOLD = 1400;

export function buildItemRules(items: Map<number, ItemData>): ItemRules {
  const get = (id: number) => items.get(id);
  const tagged = (id: number, tag: string) => !!get(id)?.tags?.includes(tag);
  const distinctFrom = (id: number) => [...new Set(get(id)?.from ?? [])];

  // Boots: the tag, or built (at any depth) from something tagged Boots.
  const bootsMemo = new Map<number, boolean>();
  const bootsLike = (id: number, depth = 0): boolean => {
    if (bootsMemo.has(id)) return bootsMemo.get(id)!;
    const it = get(id); let r = false;
    if (it && depth < 8) r = tagged(id, "Boots") || (it.from ?? []).some((f) => bootsLike(f, depth + 1));
    bootsMemo.set(id, r); return r;
  };
  const isBoots = (id: number) => !!get(id) && bootsLike(id) && (get(id)!.from?.length ?? 0) > 0;
  const isConsumable = (id: number) => tagged(id, "Consumable");
  const isTrinket = (id: number) => tagged(id, "Trinket");

  // Items built from exactly one other item, grouped by that item.
  const builtAlone = new Map<number, number[]>();
  for (const [id] of items) { const f = distinctFrom(id); if (f.length === 1 && get(f[0]!) && f[0] !== id) (builtAlone.get(f[0]!) ?? builtAlone.set(f[0]!, []).get(f[0]!)!).push(id); }
  /** A finished base: a legendary-priced assembled item, or tier 2 boots. (Not `isLegendary`, which itself looks at upgrade forms.) */
  const finishedBase = (id: number) => { const it = get(id); return !!it && (it.from?.length ?? 0) > 0 && !isConsumable(id) && !isTrinket(id) && (bootsLike(id) || it.total >= LEGENDARY_MIN_GOLD); };

  const formOf = new Map<number, number>(), quest = new Set<number>();
  for (const [base, forms] of builtAlone) {
    // Copies of one item (the same name under several ids, as in the real list: two Diadem of Songs) are ONE form, so forms are counted by NAME.
    const names = new Set(forms.map((f) => get(f)!.name));
    if (finishedBase(base) && names.size === 1) forms.forEach((f) => formOf.set(f, base));     // one upgrade of a finished item: the same slot of the build
    else if (!finishedBase(base) && names.size >= 2 && forms.every((f) => (get(f)!.base ?? 1) === 0)) forms.forEach((f) => quest.add(f));   // several FREE forms of one unfinished base: a choice (support quest items)
  }
  // K.1c: Data Dragon 16.24.1 gives the transform items (Muramana, Seraph's Embrace, Fimbulwinter, Diadem of Songs) NO recipe at all: no `from`, no `into`, not
  // purchasable, and the same `gold.total` as their base. So they are found by shape: an orphan that is not bought, priced like a finished item, next to ONE finished
  // item (by name) of the same total that shares at least two tags. The base that lists the orphan in its `into` wins (Whispering Circlet -> Diadem); otherwise the
  // closest id (3042 -> 3004, not the Arena copy 323004). Gargoyle-like items that have a recipe are not orphans and never fold.
  const tagsOf = (id: number) => new Set(get(id)?.tags ?? []);
  const shared = (a: number, b: number) => { const t = tagsOf(b); return [...tagsOf(a)].filter((x) => t.has(x)).length; };
  const MIN_SHARED_TAGS = 2;
  for (const [id, it] of items) {
    if (formOf.has(id) || quest.has(id) || it.purchasable !== false || it.from?.length || it.into?.length || it.total < LEGENDARY_MIN_GOLD) continue;
    const cands = [...items].filter(([b, bi]) => b !== id && !formOf.has(b) && !quest.has(b) && bi.total === it.total && finishedBase(b) && !bootsLike(b) && shared(id, b) >= MIN_SHARED_TAGS);
    const linked = cands.filter(([, bi]) => bi.into?.includes(id));
    const from = linked.length ? linked : cands, top = Math.max(0, ...from.map(([b]) => shared(id, b))), pool = from.filter(([b]) => shared(id, b) === top);   // the most shared tags (Seraph's shares 3 with Archangel's Staff, only 2 with Manamune of the same price)
    if (new Set(pool.map(([, bi]) => bi.name)).size !== 1) continue;       // none or ambiguous: no guess
    formOf.set(id, pool.map(([b]) => b).sort((a, b) => Math.abs(a - id) - Math.abs(b - id) || a - b)[0]!);
  }
  const canonical = (id: number): number => { let cur = id; for (let i = 0; i < 8 && formOf.has(cur); i++) cur = formOf.get(cur)!; return cur; };

  const isLegendary = (id: number): boolean => {
    const it = get(id); if (!it || formOf.has(id) || quest.has(id)) return false;
    if (isBoots(id) || bootsLike(id) || isConsumable(id) || isTrinket(id)) return false;
    if (!(it.from?.length) || it.total < LEGENDARY_MIN_GOLD) return false;
    return (it.into ?? []).every((t) => formOf.get(t) === id);      // the top of its recipe tree: whatever it builds into is only its own upgrade form
  };

  const components = (id: number): Component[] => {
    const it = get(id); if (!it || it.base === 0) return [];       // a free upgrade or a quest item: nothing is bought
    const count = new Map<number, number>();
    for (const c of it.from ?? []) { const m = get(c); if (m && m.total > 0 && !isConsumable(c)) count.set(c, (count.get(c) ?? 0) + 1); }
    return [...count].map(([cid, n]) => ({ id: cid, count: n }));
  };

  // The live list gives the support line's first item NO `from` / `into` link, so it is found by fields: the gold income tag and the value of the quest items.
  const questValues = new Set([...quest].map((id) => get(id)!.total));
  const isQuestLine = (id: number): boolean => quest.has(id) || (!!get(id)?.tags?.includes("GoldPer") && questValues.has(get(id)!.total));
  const questStarter = [...items].filter(([id, it]) => !quest.has(id) && isQuestLine(id) && it.purchasable !== false && !it.from?.length && (it.base ?? 0) > 0).map(([id]) => id).sort((a, b) => a - b)[0] ?? null;

  return { canonical, isLegendary, isBoots, isQuestItem: (id) => quest.has(id), isQuestLine, questStarter, isConsumable, isTrinket, components };
}
