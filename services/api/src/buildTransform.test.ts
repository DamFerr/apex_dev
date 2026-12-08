import { describe, expect, it } from "vitest";
import { canonId, canonRow, computeBuild, isFinished, itemBlocks, type BuildRow, type ItemMeta } from "./build";

// Manamune (3004) turns into Muramana (3042) without a purchase; Data Dragon marks the base as "has an upgrade".
const items = new Map<number, ItemMeta>([
  [3004, { name: "Manamune", total: 2900, hasUpgrade: true }], [3042, { name: "Muramana", total: 2900, hasUpgrade: false }],
  [3078, { name: "Trinity Force", total: 3333, hasUpgrade: false }], [3508, { name: "Essence Reaver", total: 3200, hasUpgrade: false }],
  [3071, { name: "Black Cleaver", total: 3000, hasUpgrade: false }],
  [3003, { name: "Archangel's Staff", total: 2600, hasUpgrade: true }], [3040, { name: "Seraph's Embrace", total: 2600, hasUpgrade: false }],
  [3006, { name: "Berserker's Greaves", total: 1100, hasUpgrade: false, boots: true }],
]);
const game = (buys: number[], final: number[], win = 1): BuildRow => ({ perks: null, items: JSON.stringify(final), buys: JSON.stringify(buys), spell1: 4, spell2: 14, win });
/** 12 games: Manamune bought first, Trinity second, Essence Reaver third; the transform shows up late (or the game ends with Muramana only). */
const rows = (n = 12) => Array.from({ length: n }, (_, i) => i % 2
  ? game([3004, 3078, 3508, 3042], [3042, 3078, 3508, 3006], i % 3 ? 1 : 0)   // timeline records the transform as a late "purchase"
  : game([3004, 3078, 3508], [3042, 3078, 3508, 3006], i % 3 ? 1 : 0));      // timeline only has the purchase, the inventory the transformed item

describe("transform items (Muramana -> Manamune)", () => {
  it("the base form counts as finished, the transformed form maps to it", () => {
    expect(isFinished(items.get(3004))).toBe(true);
    expect(canonId(3042, items)).toBe(3004); expect(canonId(3040, items)).toBe(3003); expect(canonId(3078, items)).toBe(3078);
  });
  it("canonRow rewrites inventory and purchases, keeps the order and is idempotent", () => {
    const r = canonRow(game([3004, 3078, 3042], [3042, 3078]), items);
    expect(JSON.parse(r.items)).toEqual([3004, 3078]); expect(JSON.parse(r.buys!)).toEqual([3004, 3078, 3004]);
    expect(canonRow(r, items)).toBe(r);
  });
  it("Manamune keeps its early purchase place in the build order, whatever the timeline records for the transform", () => {
    const b = computeBuild("Ezreal", null, rows(), items, false);
    expect(b.corePath?.items.map((i) => i.id)).toEqual([3004, 3078, 3508]);
    expect(b.buildOrder?.items.map((i) => i.id)).toEqual([3004, 3006, 3078, 3508]);   // boots never seen in a timeline: 2nd place (existing rule)
  });
  it("the item is listed once, as the base form, in every block", () => {
    const blocks = itemBlocks(rows(), items);
    const ids = blocks.flatMap((x) => x.items.map((i) => i.id));
    expect(ids).toContain(3004); expect(ids).not.toContain(3042); expect(new Set(ids).size).toBe(ids.length);
  });
  it("Seraph's Embrace is shown as Archangel's Staff", () => {
    const a = Array.from({ length: 12 }, () => game([3003, 3078, 3508], [3040, 3078, 3508]));
    expect(computeBuild("Karthus", null, a, items, false).corePath?.items.map((i) => i.id)).toEqual([3003, 3078, 3508]);
  });
  it("a non-core item bought in between does not move a core item", () => {
    // 3071 is bought first in a few games but is not one of the three most kept items
    const a = [...Array.from({ length: 12 }, () => game([3004, 3078, 3508], [3004, 3078, 3508])), ...Array.from({ length: 2 }, () => game([3071, 3508, 3078, 3004], [3071, 3004, 3078, 3508]))];
    expect(computeBuild("Ezreal", null, a, items, false).corePath?.items.map((i) => i.id)).toEqual([3004, 3078, 3508]);
  });
});
