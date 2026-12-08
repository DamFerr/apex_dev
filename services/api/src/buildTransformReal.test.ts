import { describe, expect, it } from "vitest";
import { canonMap, computeBuild, corePath, itemBlocks, type BuildRow, type ItemMeta } from "./build";
import { transformPairs } from "./ddragon";

// What real Data Dragon can look like, and the first fix (one id per name, name match only) did not survive:
// the same name under several ids, or a transform that is only recognisable by its shape.
const base: [number, ItemMeta][] = [
  [3078, { name: "Trinity Force", total: 3333, hasUpgrade: false }], [3508, { name: "Essence Reaver", total: 3200, hasUpgrade: false }],
  [3006, { name: "Berserker's Greaves", total: 1100, hasUpgrade: false, boots: true }],
];
const game = (buys: number[], final: number[], win = 1): BuildRow => ({ perks: null, items: JSON.stringify(final), buys: JSON.stringify(buys), spell1: 4, spell2: 14, win });

describe("transformPairs (Data Dragon shape)", () => {
  const data = {
    "3004": { gold: { total: 2900 }, from: ["3070", "3086"] }, "3042": { gold: { total: 2900 }, from: ["3004"] },
    "3078": { gold: { total: 3333 }, from: ["3057", "3044"] }, "3070": { gold: { total: 400 } },
    "3862": { gold: { total: 400 }, from: ["3850"] }, "3850": { gold: { total: 400 } },          // support quest upgrade: cheap, never a transform
    "3047": { gold: { total: 1100 }, from: ["1001"] }, "1001": { gold: { total: 300 } },          // normal single-ingredient upgrade: costs more
  };
  it("finds only the transformed items, by one ingredient and equal price", () => {
    expect([...transformPairs(data)]).toEqual([[3042, 3004]]);
  });
});

describe("canonMap on a Data Dragon that is not tidy", () => {
  it("maps EVERY id that carries the transformed name (same name, several ids)", () => {
    const items = new Map<number, ItemMeta>([...base, [3004, { name: "Manamune", total: 2900, hasUpgrade: true }], [3042, { name: "Muramana", total: 2900, hasUpgrade: false }],
      [223042, { name: "Muramana", total: 2900, hasUpgrade: false }], [223004, { name: "Manamune", total: 2900, hasUpgrade: true }]]);
    const m = canonMap(items);
    expect(m.get(3042)).toBe(3004); expect(m.get(223042)).toBe(3004); expect(m.get(223004)).toBe(3004); expect(m.has(3004)).toBe(false);
  });
  it("maps by shape when the name is not the one we know", () => {
    const items = new Map<number, ItemMeta>([...base, [3004, { name: "Manamune (renamed)", total: 2900, hasUpgrade: false }], [3042, { name: "Muramana (renamed)", total: 2900, hasUpgrade: false, transformOf: 3004 }]]);
    expect(canonMap(items).get(3042)).toBe(3004);
  });
  it("a game that ends with ANY copy of the transformed item shows the base once, in every block", () => {
    const items = new Map<number, ItemMeta>([...base, [3004, { name: "Manamune", total: 2900, hasUpgrade: true }], [3042, { name: "Muramana", total: 2900, hasUpgrade: false }], [223042, { name: "Muramana", total: 2900, hasUpgrade: false }]]);
    const rows = Array.from({ length: 12 }, (_, i) => game([3004, 3078, 3508], [i % 2 ? 3042 : 223042, 3078, 3508, 3006]));
    const ids = itemBlocks(rows, items).flatMap((b) => b.items.map((x) => x.id));
    expect(ids).toContain(3004); expect(ids).not.toContain(3042); expect(ids).not.toContain(223042);
    expect(computeBuild("Ezreal", null, rows, items, false).buildOrder?.items.map((x) => x.id)).toContain(3004);
  });
});

describe("one order rule: the most common order wins", () => {
  const items = new Map<number, ItemMeta>([...base, [3004, { name: "Manamune", total: 2900, hasUpgrade: true }]]);
  // A=Manamune 3004, B=Trinity 3078, C=Essence Reaver 3508. 6 games A B C, 5 games B C A: the AVERAGE place gives B A C, an order nobody played.
  const rows = [...Array.from({ length: 6 }, () => game([3004, 3078, 3508], [3004, 3078, 3508, 3006])), ...Array.from({ length: 5 }, () => game([3078, 3508, 3004], [3004, 3078, 3508, 3006]))];
  it("corePath is the order most games played", () => {
    expect(corePath(rows, items)?.items.map((x) => x.id)).toEqual([3004, 3078, 3508]);
  });
  it("the build order keeps the core in that order, with the boots placed around it", () => {
    const o = computeBuild("Ezreal", null, rows, items, false).buildOrder!.items.map((x) => x.id);
    expect(o.filter((id) => id !== 3006)).toEqual([3004, 3078, 3508]); expect(o).toContain(3006);
  });
});
