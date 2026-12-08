import { describe, expect, it } from "vitest";
import { computeBuild, ingredients, MAX_ORDER_STEPS, purchaseOrder, type BuildRow, type ItemMeta } from "./build";

// Components: Boots 1001, Long Sword 1036, Amplifying Tome 1052, Sheen-like 3057. Core: 3100 (from 3057 + 1052), 3089 (from 1052), 3157 (from 1036). Boots 3020 (from 1001). Support quest 3871.
const items = new Map<number, ItemMeta>([
  [1001, { name: "Boots", total: 300, hasUpgrade: true, boots: true }], [3020, { name: "Sorcerer's Shoes", total: 1100, hasUpgrade: false, boots: true, from: [1001] }],
  [1036, { name: "Long Sword", total: 350, hasUpgrade: true }], [1052, { name: "Amplifying Tome", total: 435, hasUpgrade: true }], [3057, { name: "Sheen", total: 700, hasUpgrade: true, from: [1052] }],
  [3100, { name: "Lich Bane", total: 3000, hasUpgrade: false, from: [3057, 1052] }], [3089, { name: "Rabadon's", total: 3500, hasUpgrade: false, from: [1052] }], [3157, { name: "Zhonya's", total: 3000, hasUpgrade: false, from: [1036] }],
  [3871, { name: "Zaz'Zak's Realmspike", total: 400, hasUpgrade: false }], [2055, { name: "Control Ward", total: 75, hasUpgrade: false }], [2003, { name: "Health Potion", total: 50, hasUpgrade: false }],
  [3999, { name: "Ranged Item", total: 3000, hasUpgrade: false }],
]);
const game = (buys: number[], final: number[], win = 1): BuildRow => ({ perks: null, items: JSON.stringify(final), buys: JSON.stringify(buys), spell1: 4, spell2: 14, win });
const path = (...ids: number[]) => ({ items: ids.map((id) => ({ id, name: items.get(id)?.name ?? String(id), count: 1 })), games: 20, wins: 10 });
const ids = (p: ReturnType<typeof purchaseOrder>) => p?.items.map((i) => i.id);
const typical = (n = 20) => Array.from({ length: n }, (_, i) => game([1052, 3057, 2055, 3100, 1001, 3020, 1036, 3157, 2003, 3089], [3100, 3157, 3089, 3020, 2055], i % 2));
const order = path(3100, 3020, 3157, 3089);

describe("purchaseOrder", () => {
  it("extends the finished order with components and the first boots, in the order they are bought", () => {
    const p = purchaseOrder(typical(), items, order)!;
    expect(ids(p)).toEqual([1052, 3057, 3100, 1001, 3020, 1036, 3157, 3089]);
    expect(p.games).toBe(20); expect(p.wins).toBe(10);
  });
  it("always holds every item of the build order, once, with the core items in the order the build order gives", () => {
    const p = ids(purchaseOrder(typical(), items, path(3157, 3020, 3100, 3089)))!;
    for (const id of [3157, 3020, 3100, 3089]) expect(p.filter((x) => x === id)).toHaveLength(1);
    expect(p.filter((x) => [3157, 3100, 3089].includes(x))).toEqual([3157, 3100, 3089]);
  });
  it("leaves out wards, potions, sold items and things the player did not keep", () => {
    const p = ids(purchaseOrder(typical(), items, order))!;
    expect(p).not.toContain(2055); expect(p).not.toContain(2003);
    const sold = Array.from({ length: 20 }, () => game([3999, 1052, 3100, 1001, 3020, 3157, 3089], [3100, 3157, 3089, 3020]));
    expect(ids(purchaseOrder(sold, items, order))).not.toContain(3999);
  });
  it("shows only the highest components of each item: the epic ones, the basic ones only when an item has no epic component", () => {
    // Lich Bane = Sheen (epic, built from the Amplifying Tome) + Amplifying Tome: only Sheen. Zhonya's = Long Sword only: no epic component, so the Long Sword stays.
    expect(ids(purchaseOrder(typical(), items, path(3100, 3157)))).toEqual([3057, 3100, 1036, 3157]);
    // Rabadon's = Amplifying Tome only: nothing epic to show instead, so the Amplifying Tome is its component (and Sheen is still Lich Bane's).
    expect(ids(purchaseOrder(typical(), items, path(3100, 3089)))).toEqual([1052, 3057, 3100, 3089]);
  });
  it("is null under the minimum number of games, without a build order, and without timelines", () => {
    expect(purchaseOrder(typical(5), items, order)).toBeNull();
    expect(purchaseOrder(typical(), items, null)).toBeNull();
    expect(purchaseOrder(typical(), items, { items: [], games: 0, wins: 0 })).toBeNull();
    expect(purchaseOrder(Array.from({ length: 20 }, () => ({ ...game([], [3100]), buys: null })), items, order)).toBeNull();
  });
  it("ignores games that did not keep every core item", () => {
    const rows = [...typical(12), ...Array.from({ length: 30 }, () => game([1052, 3100], [3100]))];
    expect(purchaseOrder(rows, items, order)!.games).toBe(12);
  });
  it("shows no boots at all when the build order has no boots slot", () => {
    const p = ids(purchaseOrder(typical(), items, path(3100, 3157, 3089)))!;
    expect(p).not.toContain(1001); expect(p).not.toContain(3020);
    expect(p).toEqual([1052, 3057, 3100, 1036, 3157, 3089]);
  });
  it("puts the support quest item where it is bought, first when no timeline shows it", () => {
    const sup = Array.from({ length: 20 }, () => game([1052, 3871, 3100, 3157, 3089], [3871, 3100, 3157, 3089]));
    expect(ids(purchaseOrder(sup, items, path(3871, 3100, 3157, 3089)))).toEqual([1052, 3871, 3057, 3100, 1036, 3157, 3089]);   // Sheen and the Long Sword are the highest components of Lich Bane and Zhonya's, bought or not
    const none = Array.from({ length: 20 }, () => game([3100, 3157, 3089], [3871, 3100, 3157, 3089]));
    expect(ids(purchaseOrder(none, items, path(3100, 3157, 3089, 3871)))![0]).toBe(3871);   // final inventory has it, timeline never recorded it
  });
  it("never shows more than MAX_ORDER_STEPS and keeps the build order's own items", () => {
    const many = new Map(items); const comps = [5001, 5002, 5003, 5004, 5005, 5006, 5007, 5008];
    for (const c of comps) many.set(c, { name: `Comp ${c}`, total: 400, hasUpgrade: true });
    many.set(3100, { ...many.get(3100)!, from: comps }); 
    const rows = Array.from({ length: 20 }, () => game([...comps, 3100, 1001, 3020, 3157, 3089], [3100, 3157, 3089, 3020]));
    const p = ids(purchaseOrder(rows, many, order))!;
    expect(p.length).toBeLessThanOrEqual(MAX_ORDER_STEPS);
    for (const id of [3100, 3020, 3157, 3089]) expect(p).toContain(id);
  });
  it("never puts a component after something it is built into", () => {
    const rows = Array.from({ length: 20 }, () => game([3100, 1052, 1001, 3020, 3157, 3089], [3100, 3157, 3089, 3020]));
    const p = ids(purchaseOrder(rows, items, order))!;
    expect(p.indexOf(1052)).toBeLessThan(p.indexOf(3100)); expect(p.indexOf(1001)).toBeLessThan(p.indexOf(3020));
  });
  it("ignores ids Data Dragon does not know and survives a recipe cycle", () => {
    const cyc = new Map(items); cyc.set(1052, { ...cyc.get(1052)!, from: [3057] });   // 3057 -> 1052 -> 3057
    expect(ingredients(3100, cyc).size).toBeGreaterThan(0);
    const rows = Array.from({ length: 20 }, () => game([424242, 1052, 3057, 3100, 1001, 3020, 3157, 3089], [3100, 3157, 3089, 3020, 424243]));
    const p = ids(purchaseOrder(rows, cyc, order))!;
    expect(p).not.toContain(424242); expect(new Set(p).size).toBe(p.length);
  });
  it("counts a repeated or undone-and-rebought purchase once", () => {
    const rows = Array.from({ length: 20 }, () => game([1052, 1052, 3100, 1052, 1001, 3020, 3157, 3089], [3100, 3157, 3089, 3020]));
    expect(ids(purchaseOrder(rows, items, order))!.filter((x) => x === 1052)).toHaveLength(1);
  });
});

describe("computeBuild", () => {
  it("returns the purchase order next to the build order, containing all of its items", () => {
    const b = computeBuild("Ahri", "MID", typical(20), items);
    expect(b.buildOrder).toBeTruthy(); expect(b.purchaseOrder).toBeTruthy();
    for (const i of b.buildOrder!.items) expect(b.purchaseOrder!.items.map((x) => x.id)).toContain(i.id);
    expect(b.purchaseOrder!.items.length).toBeGreaterThan(b.buildOrder!.items.length);
  });
  it("has no purchase order without timeline games", () => {
    const b = computeBuild("Ahri", "MID", typical(20).map((r) => ({ ...r, buys: null })), items);
    expect(b.purchaseOrder ?? null).toBeNull();
  });
});

describe("variants", () => {
  // Manamune (3004) is built from a Tear (3070); the variant must show it, from its own games, and still hold every item of its own build order.
  const v = new Map<number, ItemMeta>([
    [3070, { name: "Tear of the Goddess", total: 400, hasUpgrade: true }], [3004, { name: "Manamune", total: 2900, hasUpgrade: true, stats: ["ad"], from: [3070] }],
    [3078, { name: "Trinity Force", total: 3333, hasUpgrade: false, stats: ["ad"] }], [3508, { name: "Essence Reaver", total: 3200, hasUpgrade: false, stats: ["ad"] }],
    [3006, { name: "Berserker's Greaves", total: 1100, hasUpgrade: false, boots: true }],
  ]);
  it("a variant has its own purchase order with its components, and every item of its build order", async () => {
    const { buildVariants } = await import("./buildKinds");
    const rows = Array.from({ length: 40 }, () => game([3070, 3078, 3004, 3006, 3508], [3078, 3004, 3508, 3006]));
    const b = buildVariants("Ezreal", "ADC", rows, v)[0]!.build;
    const po = b.purchaseOrder!.items.map((i) => i.id);
    expect(po).toContain(3070); expect(po.indexOf(3070)).toBeLessThan(po.indexOf(3004));
    for (const i of b.buildOrder!.items) expect(po).toContain(i.id);
  });
});
