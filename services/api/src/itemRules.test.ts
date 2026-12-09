import { describe, expect, it } from "vitest";
import { buildItemRules, LEGENDARY_MIN_GOLD, type ItemData } from "./itemRules";

// A small item list shaped like the real Data Dragon 16.24.1 facts found by scripts/check-items.mjs.
const I = (name: string, total: number, o: Partial<ItemData> = {}): ItemData => ({ name, total, base: total, purchasable: true, ...o });
const items = new Map<number, ItemData>([
  [1001, I("Boots", 300, { tags: ["Boots"], into: [3158, 3020] })], [1002, I("Slightly Magical Footwear", 300, { tags: ["Boots"], purchasable: false })],
  [3158, I("Ionian Boots of Lucidity", 900, { tags: ["Boots"], from: [1001, 3113], base: 350, into: [3159] })], [3113, I("Glowing Mote", 250)],
  [3159, I("Crimson Lucidity", 900, { tags: ["Boots"], from: [3158], base: 0, purchasable: false })],
  [3020, I("Sorcerer's Shoes", 1100, { tags: ["Boots"], from: [1001], into: [3021] })], [3021, I("Spellslinger's Shoes", 1100, { from: [3020], base: 0 })],   // no Boots tag: still boots by recipe
  [3009, I("Symbiotic Soles", 900, { tags: ["Boots"], from: [1001], purchasable: false, into: [3010] })], [3010, I("Synchronized Souls", 900, { tags: ["Boots"], from: [3009], base: 0, into: [3011] })], [3011, I("Forever Forward", 900, { tags: ["Boots"], from: [3010], base: 0 })],
  [3004, I("Manamune", 2900, { from: [3070, 3133, 1037], into: [3042] })], [3042, I("Muramana", 2900, { from: [3004], base: 0, purchasable: false })],
  [3070, I("Tear of the Goddess", 400, { into: [3004] })], [3133, I("Caulfield's Warhammer", 1100, { into: [3004] })], [1037, I("Pickaxe", 875, { into: [3004] })],
  [3078, I("Trinity Force", 3333, { from: [3057, 3044, 3191], base: 333 })], [3057, I("Sheen", 700, { from: [1052], into: [3078] })], [3044, I("Phage", 1100, { from: [1036], into: [3078] })], [3191, I("Hearthbound Axe", 1000, { into: [3078] })],
  [1052, I("Amplifying Tome", 400, { into: [3057] })], [1036, I("Long Sword", 350, { into: [3044] })],
  [3102, I("Whispering Circlet", 2200, { from: [3057, 3044], into: [3103] })], [3103, I("Diadem of Songs", 2500, { from: [3102], base: 300, purchasable: false })],
  [3001, I("Overlord's Bloodmail", 3300, { from: [3002, 3002, 3003] })], [3002, I("Tunneler", 1100)], [3003, I("Mid Part", 900)],
  [3680, I("Mejai's Soulstealer", 1500, { from: [3681] })], [3681, I("Dark Seal", 350)],
  [3801, I("Guardian's Horn", 950, { from: [3802], tags: ["Lane"] })], [3802, I("Rejuvenation Bead", 300)],
  [2003, I("Health Potion", 50, { tags: ["Consumable"] })], [3340, I("Stealth Ward", 0, { tags: ["Trinket"] })],
  [3865, I("World Atlas", 400, { tags: ["Lane"], base: 400 })], [3866, I("Runic Compass", 400, { from: [3865], base: 0, into: [3867] })], [3867, I("Bounty of Worlds", 400, { from: [3866], base: 0, into: [3869, 3870, 3871, 3876, 3877] })],
  [3869, I("Celestial Opposition", 400, { from: [3867], base: 0 })], [3870, I("Dream Maker", 400, { from: [3867], base: 0 })], [3871, I("Zaz'Zak's Realmspike", 400, { from: [3867], base: 0 })], [3876, I("Solstice Sleigh", 400, { from: [3867], base: 0 })], [3877, I("Bloodsong", 400, { from: [3867], base: 0 })],
]);
const r = buildItemRules(items);

describe("upgrade forms are shown and counted as their base form", () => {
  it("a free transform: Muramana is Manamune", () => { expect(r.canonical(3042)).toBe(3004); expect(r.canonical(3004)).toBe(3004); });
  it("a paid upgrade of one finished item: Diadem of Songs is Whispering Circlet", () => expect(r.canonical(3103)).toBe(3102));
  it("tier 3 boots are their tier 2 boots, even without the Boots tag, and chains resolve to the first tier 2", () => {
    expect(r.canonical(3159)).toBe(3158); expect(r.canonical(3021)).toBe(3020); expect(r.canonical(3011)).toBe(3009);
  });
  it("an item built from ONE unfinished component is a normal item (Sheen is not an upgrade of the Tome)", () => { expect(r.canonical(3057)).toBe(3057); expect(r.canonical(3044)).toBe(3044); });
  it("copies of one form under several ids (the real list has two Diadem of Songs) are one form", () => {
    const dup = new Map(items); dup.set(223103, I("Diadem of Songs", 2500, { from: [3102], base: 300, purchasable: false }));
    const d = buildItemRules(dup);
    expect(d.canonical(3103)).toBe(3102); expect(d.canonical(223103)).toBe(3102); expect(d.isLegendary(3102)).toBe(true); expect(d.isLegendary(223103)).toBe(false);
  });
  it("two DIFFERENT upgrades of one finished item are a choice, not a fold (nothing is folded)", () => {
    const two = new Map(items); two.set(3999, I("Other Form", 2900, { from: [3004], base: 0, purchasable: false }));
    const t = buildItemRules(two);
    expect(t.canonical(3042)).toBe(3042); expect(t.canonical(3999)).toBe(3999);
  });
  it("unknown ids come back unchanged", () => expect(r.canonical(999999)).toBe(999999));
});

describe("legendary items", () => {
  it("assembled, finished, priced like one", () => { for (const id of [3004, 3078, 3102, 3001, 3680]) expect(r.isLegendary(id), String(id)).toBe(true); });
  it("an item that builds into its own upgrade form is still finished (Manamune, Whispering Circlet)", () => { expect(r.isLegendary(3004)).toBe(true); expect(r.isLegendary(3102)).toBe(true); });
  it("the upgrade forms themselves are not separate legendary items", () => { expect(r.isLegendary(3042)).toBe(false); expect(r.isLegendary(3103)).toBe(false); });
  it("components, boots, consumables, trinkets, support and starter items are not", () => {
    for (const id of [3057, 3044, 3133, 1052, 3158, 3020, 2003, 3340, 3801, 3865, 3867, 3869]) expect(r.isLegendary(id), String(id)).toBe(false);
  });
  it("the price line is documented", () => { expect(LEGENDARY_MIN_GOLD).toBe(1400); expect(items.get(3680)!.total).toBeGreaterThanOrEqual(LEGENDARY_MIN_GOLD); expect(items.get(3801)!.total).toBeLessThan(LEGENDARY_MIN_GOLD); });
});

describe("boots", () => {
  it("tier 2 boots end a game; the base Boots and the free rune boots do not", () => { expect(r.isBoots(3158)).toBe(true); expect(r.isBoots(3020)).toBe(true); expect(r.isBoots(3009)).toBe(true); expect(r.isBoots(1001)).toBe(false); expect(r.isBoots(1002)).toBe(false); });
  it("boots are never legendary", () => expect(r.isLegendary(3158)).toBe(false));
});

describe("support quest items are found by their shape: several free forms of one unfinished base", () => {
  it("the five forms are quest items, the base and the starter are not", () => {
    for (const id of [3869, 3870, 3871, 3876, 3877]) expect(r.isQuestItem(id), String(id)).toBe(true);
    for (const id of [3865, 3866, 3867, 3004, 3042]) expect(r.isQuestItem(id), String(id)).toBe(false);
  });
  it("a quest item is shown as it is (a choice), not folded into the base", () => { expect(r.canonical(3870)).toBe(3870); });
});

describe("direct components", () => {
  it("only the level directly under the item, never the parts inside a component", () => {
    expect(r.components(3078).map((c) => c.id)).toEqual([3057, 3044, 3191]);   // Sheen, Phage, Hearthbound Axe (no Amplifying Tome, no Long Sword)
    expect(r.components(3004).map((c) => c.id)).toEqual([3070, 3133, 1037]);
  });
  it("counts a component used twice", () => expect(r.components(3001)).toEqual([{ id: 3002, count: 2 }, { id: 3003, count: 1 }]));
  it("tier 2 boots: the base Boots and the extra part", () => expect(r.components(3158).map((c) => c.id)).toEqual([1001, 3113]));
  it("a free upgrade and a quest item have no components (nothing is bought)", () => { expect(r.components(3042)).toEqual([]); expect(r.components(3870)).toEqual([]); });
  it("no consumables, none for unknown items", () => { expect(r.components(999999)).toEqual([]); });
});

// K.1c: the REAL 16.24.1 shape (facts-report, Dec 9 2026): transform items have no from / into, are not purchasable and cost the same as their base.
describe("transform items without a recipe (real Data Dragon 16.24.1) fold into their base by shape", () => {
  const O = (name: string, total: number, tags: string[], o: Partial<ItemData> = {}): ItemData => ({ name, total, base: total, purchasable: true, tags, ...o });
  const real = new Map<number, ItemData>([
    [3070, I("Tear of the Goddess", 400)], [3133, I("Caulfield's Warhammer", 1100)], [1036, I("Long Sword", 350)], [3802, I("Lost Chapter", 1100)], [3108, I("Fiendish Codex", 900)],
    [3004, O("Manamune", 2900, ["Damage", "Mana", "CooldownReduction", "OnHit", "AbilityHaste"], { base: 1100, from: [3070, 3133, 1036] })],
    [323004, O("Manamune", 2900, ["Damage", "Mana", "CooldownReduction", "OnHit", "AbilityHaste"], { base: 1100, from: [3070, 3133, 1036] })],
    [223004, O("Manamune", 2500, ["Damage", "Mana"])],
    [3042, O("Muramana", 2900, ["Damage", "Mana", "CooldownReduction", "OnHit", "ArmorPenetration"], { purchasable: false })],
    [323042, O("Muramana", 2900, ["Damage", "Mana", "CooldownReduction", "OnHit", "ArmorPenetration"], { purchasable: false })],
    [223042, O("Muramana", 2500, ["Damage", "Mana"], { purchasable: false })],
    [3003, O("Archangel's Staff", 2900, ["SpellDamage", "Mana", "AbilityHaste"], { base: 450, from: [3070, 3802, 3108] })],
    [3040, O("Seraph's Embrace", 2900, ["SpellDamage", "Mana", "AbilityHaste"], { purchasable: false })],
    [2526, O("Whispering Circlet", 2250, ["Health", "Mana", "ManaRegen"], { base: 850, from: [3070, 3802], into: [2530] })],
    [322526, O("Whispering Circlet", 2250, ["Health", "Mana", "ManaRegen"], { base: 850, from: [3070, 3802], into: [322530] })],
    [2530, O("Diadem of Songs", 2250, ["Health", "Mana", "ManaRegen", "AbilityHaste"], { purchasable: false })],
    [322530, O("Diadem of Songs", 2250, ["Health", "Mana", "ManaRegen", "AbilityHaste"], { purchasable: false })],
    [3193, O("Gargoyle Stoneplate", 3150, ["Armor", "Active"], { base: 1350, from: [3070, 3133], purchasable: false })],
    [9001, O("Some Passive Relic", 3000, ["Armor"], { purchasable: false })],      // an orphan with no finished item of its price next to it: stays alone
  ]);
  const R = buildItemRules(real);
  it("Muramana, Seraph's Embrace and Diadem of Songs count as their base; the nearest id wins over the Arena copy", () => {
    expect(R.canonical(3042)).toBe(3004); expect(R.canonical(323042)).toBe(323004);
    expect(R.canonical(3040)).toBe(3003); expect(R.canonical(2530)).toBe(2526); expect(R.canonical(322530)).toBe(322526);
  });
  it("the base stays legendary, Whispering Circlet becomes legendary, the forms themselves are not", () => {
    for (const id of [3004, 3003, 2526]) expect(R.isLegendary(id)).toBe(true);
    for (const id of [3042, 3040, 2530]) expect(R.isLegendary(id)).toBe(false);
  });
  it("too few shared tags, a recipe, or no match: nothing is folded", () => {
    expect(R.canonical(223042)).toBe(223042);      // Arena copy: its base has no recipe, so there is no finished item of its price
    expect(R.canonical(3193)).toBe(3193);          // has a recipe: not an orphan
    expect(R.canonical(9001)).toBe(9001);
  });
});
