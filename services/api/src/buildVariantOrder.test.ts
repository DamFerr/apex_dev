import { describe, expect, it } from "vitest";
import { buildVariants, extractGame, settleOrder } from "./buildKinds";
import type { BuildRow, ItemMeta } from "./build";

// Games without a timeline only know the final inventory, in SLOT order (an item built from an early Tear keeps slot 1), not the order the items were bought.
// The order of a build must come from timeline games only; the three items themselves may come from every game.
const items = new Map<number, ItemMeta>([
  [3078, { name: "Trinity Force", total: 3333, hasUpgrade: false, stats: ["ad"] }], [3004, { name: "Manamune", total: 2900, hasUpgrade: true, stats: ["ad"] }],
  [3508, { name: "Essence Reaver", total: 3200, hasUpgrade: false, stats: ["ad"] }], [3006, { name: "Berserker's Greaves", total: 1100, hasUpgrade: false, boots: true }],
]);
const game = (buys: number[] | null, final: number[], win = 1): BuildRow => ({ perks: null, items: JSON.stringify(final), ...(buys ? { buys: JSON.stringify(buys) } : {}), spell1: 4, spell2: 14, win });
const names = (ids: { id: number }[]) => ids.map((i) => items.get(i.id)!.name);

describe("build order of a variant", () => {
  const rows = [
    ...Array.from({ length: 20 }, () => game([3078, 3004, 3508], [3078, 3004, 3508])),          // timeline: Trinity, Manamune, Reaver
    ...Array.from({ length: 80 }, () => game(null, [3004, 3078, 3508])),                          // no timeline: Manamune sits in slot 1 (early Tear)
  ];
  it("follows the games that have a timeline, not the inventory slots of the others", () => {
    const v = buildVariants("Ezreal", "ADC", rows, items)[0]!;
    expect(names(v.build.corePath!.items)).toEqual(["Trinity Force", "Manamune", "Essence Reaver"]);
    expect(names(v.build.itemBlocks.find((b) => b.name === "Core items")!.items)).toEqual(["Trinity Force", "Manamune", "Essence Reaver"]);
  });
  it("the games of the build count every game that kept the same three items", () => {
    expect(buildVariants("Ezreal", "ADC", rows, items)[0]!.build.corePath!.games).toBe(100);
  });
  it("without any timeline the old behaviour stays (inventory order)", () => {
    const v = buildVariants("Ezreal", "ADC", rows.filter((r) => !r.buys), items)[0]!;
    expect(names(v.build.corePath!.items)).toEqual(["Manamune", "Trinity Force", "Essence Reaver"]);
  });
});

describe("games without a timeline do not split a build by inventory slot", () => {
  // 30 timeline games buy Manamune, Trinity, Reaver; 90 games without timeline hold the same items in slot order (Reaver in slot 1, then Trinity, then Manamune).
  // Left in slot order they were a different signature and could get another label and another first item.
  const rows = [
    ...Array.from({ length: 30 }, () => game([3004, 3078, 3508], [3004, 3078, 3508])),
    ...Array.from({ length: 90 }, () => game(null, [3508, 3078, 3004])),
  ];
  it("puts their items in the order the timeline games buy them: one build, the timeline order", () => {
    const v = buildVariants("Ezreal", "ADC", rows, items);
    expect(v.length).toBe(1);
    expect(names(v[0]!.build.corePath!.items)).toEqual(["Manamune", "Trinity Force", "Essence Reaver"]);
    expect(v[0]!.games).toBe(120);
  });
  it("settleOrder leaves timeline games untouched and keeps slot order for items no timeline shows", () => {
    const only = rows.filter((r) => !r.buys);
    expect(settleOrder(only.map((r) => extractGame(r, items)!)).map((g) => g.core)).toEqual(only.map(() => [3508, 3078, 3004]));
  });
});
