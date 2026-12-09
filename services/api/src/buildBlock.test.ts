import { describe, expect, it } from "vitest";
import { buildBlock } from "./buildBlock";
import type { BuildRow } from "./build";
import { buildItemRules, type ItemData } from "./itemRules";

// Item list shaped like the real Data Dragon facts (see itemRules.test.ts).
const I = (name: string, total: number, o: Partial<ItemData> = {}): ItemData => ({ name, total, base: total, purchasable: true, ...o });
const items = new Map<number, ItemData>([
  [1001, I("Boots", 300, { tags: ["Boots"], into: [3158] })], [3113, I("Glowing Mote", 250)],
  [3158, I("Ionian Boots of Lucidity", 900, { tags: ["Boots"], from: [1001, 3113], base: 350, into: [3159] })], [3159, I("Crimson Lucidity", 900, { tags: ["Boots"], from: [3158], base: 0, purchasable: false })],
  [3070, I("Tear of the Goddess", 400)], [3133, I("Caulfield's Warhammer", 1100)], [1037, I("Pickaxe", 875)], [1036, I("Long Sword", 350)],
  [3004, I("Manamune", 2900, { from: [3070, 3133, 1037], into: [3042] })], [3042, I("Muramana", 2900, { from: [3004], base: 0, purchasable: false })],
  [3999, I("Endless Hunger", 3300, { from: [3133, 1037, 1036] })],
  [3078, I("Trinity Force", 3333, { from: [3057, 3044, 3191], base: 333 })], [3057, I("Sheen", 700, { into: [3078] })], [3044, I("Phage", 1100, { from: [1036], into: [3078] })], [3191, I("Hearthbound Axe", 1100, { into: [3078] })],
  [3001, I("Overlord's Bloodmail", 3300, { from: [3002, 3002, 3003] })], [3002, I("Tunneler", 1100)], [3003, I("Mid Part", 900)],
  [3865, I("World Atlas", 400, { base: 400, into: [3866] })], [3866, I("Runic Compass", 400, { from: [3865], base: 0, into: [3867] })], [3867, I("Bounty of Worlds", 400, { from: [3866], base: 0, into: [3870, 3871] })],
  [3870, I("Dream Maker", 400, { from: [3867], base: 0 })], [3871, I("Zaz'Zak's Realmspike", 400, { from: [3867], base: 0 })],
  [2003, I("Health Potion", 50, { tags: ["Consumable"] })], [1055, I("Doran's Blade", 450)],
]);
const rules = buildItemRules(items);
const row = (buys: number[] | null, final: number[], o: Partial<BuildRow> = {}): BuildRow => ({ keystone: 1, perks: null, items: JSON.stringify(final), spell1: 4, spell2: 7, win: 1, buys: buys ? JSON.stringify(buys) : null, start: JSON.stringify([1055, 2003]), ...o });

// The owner's example order: Tear, Sheen, Phage, Axe, Trinity, Boots, Ionian, ..., Manamune, ..., Endless Hunger.
const OWNER = [3070, 3057, 3044, 3191, 3078, 1001, 3158, 3133, 1037, 3004, 3133, 1037, 1036, 3999];
const FINAL = [3078, 3158, 3042, 3999];     // Muramana (the upgrade form) stands for Manamune

describe("buildBlock: games, wins and what the order is based on", () => {
  it("counts all games of the group, builds the order only from games with a timeline", () => {
    const rows = [row(OWNER, FINAL), row(OWNER, FINAL, { win: 0 }), row(null, [3999, 3004, 3078]), row(null, [3999, 3004, 3078], { win: 0 })];
    const b = buildBlock(rows, rules);
    expect(b.games).toBe(4); expect(b.wins).toBe(2); expect(b.timelineGames).toBe(2);
    expect(b.order!.games).toBe(2);     // not the 2 other games, whose slot order says nothing about purchases
  });
  it("gives no starter and no order without any timeline game (nothing is guessed from the inventory)", () => {
    const b = buildBlock([row(null, FINAL), row(null, FINAL)], rules);
    expect(b.order).toBeNull(); expect(b.starter).toBeNull(); expect(b.games).toBe(2);
  });
});

describe("buildBlock: order and purchase steps", () => {
  const b = buildBlock([row(OWNER, FINAL), row(OWNER, FINAL)], rules);
  it("first three legendary items in purchase order, the upgrade form counted as its base", () => {
    expect(b.order!.slots.filter((s) => s.kind === "legendary").map((s) => s.id)).toEqual([3078, 3004, 3999]);
  });
  it("boots slot sits after the first core item", () => {
    expect(b.order!.slots.map((s) => s.id)).toEqual([3078, 3158, 3004, 3999]);
    expect(b.order!.slots[1]!.kind).toBe("boots");
  });
  it("every item is preceded by its DIRECT components only, in the order players buy them (a later item's component can come first)", () => {
    expect(b.order!.steps.map((s) => s.id)).toEqual([3070, 3057, 3044, 3191, 3078, 1001, 3113, 3158, 3133, 1037, 3004, 3133, 1037, 1036, 3999]);
    expect(b.order!.steps.some((s) => s.id === 1052)).toBe(false);     // never the Amplifying Tome inside Sheen
    expect(b.order!.steps.find((s) => s.id === 3133 && s.forId === 3004)).toBeTruthy(); expect(b.order!.steps.find((s) => s.id === 3133 && s.forId === 3999)).toBeTruthy();
  });
  it("a component nobody bought as such is still shown, right before its item", () => {
    const i = b.order!.steps.findIndex((s) => s.id === 3113); expect(b.order!.steps[i + 1]!.id).toBe(3158);
  });
  it("keeps counts (Overlord's Bloodmail = 2 Tunnelers)", () => {
    const x = buildBlock([row([3002, 3002, 3003, 3001], [3001]), row([3002, 3002, 3003, 3001], [3001])], rules);
    expect(x.order!.steps.find((s) => s.id === 3002)).toMatchObject({ count: 2, forId: 3001 });
  });
});

describe("buildBlock: the order is a mode, not an average", () => {
  it("takes the most common ordered tuple; a swap of two items is a different tuple", () => {
    const swap = [3070, 3133, 1037, 3004, 3057, 3044, 3191, 3078, 3133, 1037, 1036, 3999];
    const rows = [row(OWNER, FINAL), row(OWNER, FINAL), row(OWNER, FINAL), row(swap, [3004, 3078, 3999]), row(swap, [3004, 3078, 3999])];
    const o = buildBlock(rows, rules).order!;
    expect(o.slots.filter((s) => s.kind === "legendary").map((s) => s.id)).toEqual([3078, 3004, 3999]);
    expect(o.games).toBe(3);
  });
  it("only items kept at the end count: a sold item does not enter the core", () => {
    const sold = [3070, 3133, 1037, 3004, 3057, 3044, 3191, 3078];       // Manamune bought, then sold
    const o = buildBlock([row(sold, [3078]), row(sold, [3078])], rules).order!;
    expect(o.slots.map((s) => s.id)).toEqual([3078]);
  });
});

describe("buildBlock: boots and support slots follow the 50% rule", () => {
  const withBoots = (n: number, total: number) => Array.from({ length: total }, (_, i) => i < n ? row(OWNER, FINAL) : row(OWNER.filter((x) => x !== 1001 && x !== 3158), [3078, 3042, 3999]));
  it("boots kept in 60% of the games: a slot", () => { expect(buildBlock(withBoots(6, 10), rules).order!.slots.some((s) => s.kind === "boots")).toBe(true); });
  it("boots kept in 40% of the games: only an option (no slot)", () => { expect(buildBlock(withBoots(4, 10), rules).order!.slots.some((s) => s.kind === "boots")).toBe(false); });
  it("the support quest item is a slot where the timeline shows it (before the first core item), none when it is the minority", () => {
    const sup = (n: number) => Array.from({ length: 10 }, (_, i) => i < n ? row([3865, 3871, ...OWNER], [...FINAL, 3871]) : row(OWNER, FINAL));
    const s = buildBlock(sup(7), rules).order!;
    expect(s.slots[0]).toEqual({ id: 3871, kind: "support" });
    expect(buildBlock(sup(3), rules).order!.slots.some((x) => x.kind === "support")).toBe(false);
  });
});

describe("buildBlock: starter set", () => {
  it("is the most common EXACT start set of the timeline games, potions and all", () => {
    const rows = [row(OWNER, FINAL, { start: JSON.stringify([2003, 2003, 1055]) }), row(OWNER, FINAL, { start: JSON.stringify([1055, 2003, 2003]) }), row(OWNER, FINAL, { start: JSON.stringify([1055, 2003]), win: 0 }),
      row(null, FINAL, { start: JSON.stringify([1055, 2003]) }), row(null, FINAL, { start: JSON.stringify([1055, 2003]) })];
    const s = buildBlock(rows, rules).starter!;
    expect(s.games).toBe(2); expect(s.wins).toBe(2);
    expect(s.items).toEqual(expect.arrayContaining([{ id: 1055, count: 1 }, { id: 2003, count: 2 }])); expect(s.items).toHaveLength(2);
  });
});
