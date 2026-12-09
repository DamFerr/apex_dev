import { describe, expect, it } from "vitest";
import { buildBlock, type BuildOrder } from "./buildBlock";
import { buildItems, itemWpasByRules, keptItems, rankBuilds } from "./buildItems";
import type { BuildRow } from "./build";
import { buildItemRules, type ItemData } from "./itemRules";

const I = (name: string, total: number, o: Partial<ItemData> = {}): ItemData => ({ name, total, base: total, purchasable: true, ...o });
const items = new Map<number, ItemData>([[1036, I("Long Sword", 350)], [1001, I("Boots", 300, { tags: ["Boots"] })], [3113, I("Glowing Mote", 250)],
  [3158, I("Ionian Boots", 900, { tags: ["Boots"], from: [1001, 3113], base: 350, into: [3159] })], [3159, I("Crimson Lucidity", 900, { tags: ["Boots"], from: [3158], base: 0, purchasable: false })],
  [3020, I("Sorcerer's Shoes", 1100, { tags: ["Boots"], from: [1001] })],
  [3004, I("Manamune", 2900, { from: [1036] })], [3042, I("Muramana", 2900, { from: [3004], base: 0, purchasable: false })]]);
for (let i = 1; i <= 9; i++) items.set(4000 + i, I(`Legendary ${i}`, 3000, { from: [1036] }));
const rules = buildItemRules(items);
const row = (final: number[], o: Partial<BuildRow> = {}): BuildRow => ({ keystone: 1, perks: null, items: JSON.stringify(final), spell1: 4, spell2: 7, win: 1, ...o });
const many = (n: number, mk: (i: number) => BuildRow) => Array.from({ length: n }, (_, i) => mk(i));
const order = (slots: [number, "legendary" | "boots" | "support"][]): BuildOrder => ({ slots: slots.map(([id, kind]) => ({ id, kind })), steps: [], games: 1, wins: 1 });

describe("keptItems", () => {
  it("folds upgrade forms into their base", () => { expect([...keptItems(row([3042, 4001]), rules)].sort()).toEqual([3004, 4001]); });
  it("a game with a timeline and no boots in the inventory (7th slot) keeps the LAST boots it bought", () => {
    expect(keptItems(row([4001], { buys: JSON.stringify([1001, 3020, 4001, 3158]) }), rules).has(3158)).toBe(true);
    expect(keptItems(row([4001]), rules).has(3158)).toBe(false);       // no timeline: cannot be repaired
    expect(keptItems(row([4001, 3020], { buys: JSON.stringify([3158]) }), rules).has(3158)).toBe(false);   // already has boots: untouched
  });
});

describe("buildItems: rest items, situational, boots options", () => {
  // 101 games, 5 legendary items each (the usual, 6 slots minus boots); order shows 3.
  const rows = [
    ...many(60, () => row([4001, 4002, 4003, 4004, 4005, 3158])),
    ...many(25, () => row([4001, 4002, 4003, 4004, 4006, 3020])),
    ...many(13, () => row([4001, 4002, 4003, 4007, 4006, 3158])),
    ...many(2, () => row([4001, 4002, 4003, 4004, 4008, 3158])),
    row([4001, 4002, 4003, 4004, 4009, 3158]),       // one stray game
  ];
  const o = order([[4001, "legendary"], [4002, "legendary"], [4003, "legendary"], [3158, "boots"]]);
  const b = buildItems(rows, rules, o);
  it("slot count = median kept legendary items minus what the order shows", () => { expect(b.restSlots).toBe(2); });
  it("rest = the most played items outside the order, exactly that many", () => { expect(b.rest.map((x) => x.id)).toEqual([4004, 4005]); expect(b.rest[0]).toMatchObject({ games: 88, wins: 88 }); });
  it("situational = every other legendary item the games kept (a one-game stray is left out, 2 games of 101 are kept)", () => { expect(b.situational.map((x) => x.id)).toEqual([4006, 4007, 4008]); });
  it("boots options leave out the main boots of the order", () => { expect(b.bootsOptions.map((x) => x.id)).toEqual([3020]); });
  it("without a boots slot every boots is an option, and a rare pair (under 5%) is not", () => {
    expect(buildItems(rows, rules, order([[4001, "legendary"]])).bootsOptions.map((x) => x.id)).toEqual([3158, 3020]);
    expect(buildItems([...many(96, () => row([4001, 3158])), ...many(4, () => row([4001, 3020]))], rules, null).bootsOptions.map((x) => x.id)).toEqual([3158]);
  });
  it("a support with 4 kept items and a 4-slot order has no rest items; no order shows the typical count of most played items", () => {
    expect(buildItems(many(10, () => row([4001, 4002, 4003, 4004])), rules, order([[4001, "legendary"], [4002, "legendary"], [4003, "legendary"], [4004, "legendary"]])).rest).toEqual([]);
    expect(buildItems(many(10, () => row([4001, 4002, 4003])), rules, null).rest.map((x) => x.id)).toEqual([4001, 4002, 4003]);
  });
  it("counts the upgrade form as its base (Muramana is Manamune)", () => {
    const x = buildItems([row([3042, 4001]), row([3004, 4001]), row([3042, 4001])], rules, null);
    expect(x.rest.find((r) => r.id === 3004)).toMatchObject({ games: 3 });
  });
  it("attaches WPA where it is known", () => {
    const w = new Map([[4004, { wpa: 0.02, lo: 0, hi: 0.04, expected: 0.5 }]]);
    expect(buildItems(rows, rules, o, w).rest[0]!.wpa).toMatchObject({ wpa: 0.02 });
  });
  it("is empty and does not fail without games", () => { expect(buildItems([], rules, null)).toEqual({ restSlots: 0, rest: [], situational: [], bootsOptions: [] }); });
});

describe("itemWpasByRules", () => {
  it("skips games without a duration and returns WPA for legendary items and boots", () => {
    expect(itemWpasByRules([row([4001, 3158])], rules).size).toBe(0);
    const rows = many(40, (i) => row(i % 2 ? [4001, 3158] : [4002, 3020], { duration: 1500, win: i % 4 === 1 ? 1 : 0 }));
    const w = itemWpasByRules(rows, rules);
    expect([...w.keys()].sort()).toEqual([3020, 3158, 4001, 4002]);
    expect(w.get(4001)!.lo).toBeLessThanOrEqual(w.get(4001)!.wpa);
  });
});

describe("rankBuilds", () => {
  const list = [{ n: "big", games: 400, wins: 224 }, { n: "tiny", games: 6, wins: 5 }, { n: "mid", games: 100, wins: 50 }];
  it("Common: most games first", () => { expect(rankBuilds(list).map((b) => b.n)).toEqual(["big", "mid", "tiny"]); });
  it("Win rate: shrunk, so 5 wins in 6 games does not beat 400 games at 56%", () => { expect(rankBuilds(list, "winrate").map((b) => b.n)).toEqual(["big", "tiny", "mid"]); });
  it("does not change the input", () => { const c = [...list]; rankBuilds(list, "winrate"); expect(list).toEqual(c); });
});

describe("buildBlock carries the K.2b parts", () => {
  it("items, spell pairs, skill order, keystones and rune pages come with the block", () => {
    const rows = many(12, () => row([4001, 4002, 4003, 4004], { buys: JSON.stringify([4001, 4002, 4003, 4004]), duration: 1700 }));
    const b = buildBlock(rows, rules);
    expect(b.items.rest).toEqual([]); expect(b.order!.slots.map((s) => s.id)).toEqual([4001, 4002, 4003, 4004]);   // the 4th item is part of the order now, so no "Then" row
    expect(b.spellPairs.length).toBeGreaterThan(0); expect(b.keystones.length).toBeGreaterThan(0); expect(Array.isArray(b.runePages)).toBe(true); expect(b.skillOrder).toBeNull();
  });
});

describe("later legendary items in the order (4th to 6th, plain items)", () => {
  const final = [4001, 4002, 4003, 4004, 4005, 4006];
  it("an ADC with six items gets all six in purchase order; only the first three carry components; nothing is left for a Then row", () => {
    const rows = many(20, () => row([...final, 3020], { buys: JSON.stringify([1036, 4001, 1001, 3020, 1036, 4002, 4003, 4006, 4005, 4004]) }));
    const o = buildBlock(rows, rules).order!;
    expect(o.slots.map((s) => s.id)).toEqual([4001, 3020, 4002, 4003, 4006, 4005, 4004]);        // bought order, not final inventory order
    expect(o.steps.filter((s) => s.kind === "component").every((s) => [4001, 4002, 4003, 3020].includes(s.forId!))).toBe(true);
    expect(o.steps.slice(-3)).toEqual([4006, 4005, 4004].map((id) => ({ id, count: 1, kind: "item", slot: "legendary", forId: null })));
    expect(buildBlock(rows, rules).items.rest).toEqual([]);
  });
  it("games without a timeline never decide the later order, and a build with three items gets no later items", () => {
    const three = many(20, () => row([4001, 4002, 4003], { buys: JSON.stringify([4001, 4002, 4003]) }));
    expect(buildBlock(three, rules).order!.slots.map((s) => s.id)).toEqual([4001, 4002, 4003]);
    const mixed = [...many(12, () => row(final, { buys: JSON.stringify([4001, 4002, 4003, 4004, 4005, 4006]) })), ...many(30, () => row([4001, 4002, 4003, 4009, 4008, 4007]))];
    expect(buildBlock(mixed, rules).order!.slots.map((s) => s.id)).toEqual([4001, 4002, 4003, 4004, 4005, 4006]);   // 4007-4009 only in games without a timeline
  });
  it("a later slot is shown when 10% of the timeline games reached it, not by the median of items (most games end before the 6th item)", () => {
    const base = (n: number) => many(n, () => row([4001, 4002, 4003, 4004], { buys: JSON.stringify([4001, 4002, 4003, 4004]) }));
    const deep = (n: number) => many(n, () => row(final, { buys: JSON.stringify([4001, 4002, 4003, 4004, 4005, 4006]) }));
    expect(buildBlock([...base(18), ...deep(2)], rules).order!.slots.map((s) => s.id)).toEqual([4001, 4002, 4003, 4004, 4005, 4006]);   // 10%: the 5th and 6th slot show
    expect(buildBlock([...base(19), ...deep(1)], rules).order!.slots.map((s) => s.id)).toEqual([4001, 4002, 4003, 4004]);               // 5%: they do not
  });
});
