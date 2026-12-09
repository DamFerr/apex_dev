import { describe, expect, it } from "vitest";
import type { BuildRow, ItemMeta } from "./build";
import { buildItemRules, type ItemData } from "./itemRules";
import { buildTypes } from "./buildTypes";

const I = (name: string, tags: string[]): ItemMeta & ItemData => ({ name, total: 3000, base: 500, hasUpgrade: false, purchasable: true, from: [1], tags });
const items = new Map<number, ItemMeta & ItemData>([
  [11, I("Tank A", ["Health", "Armor"])], [12, I("Tank B", ["Health", "SpellBlock"])], [13, I("Tank C", ["Health", "Armor"])],
  [21, I("Mage A", ["SpellDamage"])], [22, I("Mage B", ["SpellDamage"])], [23, I("Mage C", ["SpellDamage"])],
]);
const rules = buildItemRules(items);
const row = (final: number[], buys: number[] | null): BuildRow => ({ keystone: 1, perks: null, items: JSON.stringify(final), spell1: 4, spell2: 7, win: 1, start: "[]", buys: buys ? JSON.stringify(buys) : null });
const many = (n: number, r: BuildRow) => Array.from({ length: n }, () => r);

describe("buildTypes", () => {
  const timed = [...many(80, row([11, 12, 13], [11, 12, 13])), ...many(60, row([21, 22, 23], [21, 22, 23]))];
  it("games without a timeline join the type with their items, whatever the slot order, and add no type of their own", () => {
    const plain = buildTypes(timed, items, rules);
    expect(plain).toHaveLength(2);
    const types = buildTypes([...timed, ...many(200, row([23, 11, 21], null)), ...many(10, row([13, 11, 12], null))], items, rules);
    expect(types.map((t) => t.label)).toEqual(plain.map((t) => t.label));
    expect(types.map((t) => t.rows.length)).toEqual([90, 260]);
    for (const t of types) expect(t.rows.some((r) => r.buys)).toBe(true);
  });
  it("leaves out games without three finished items", () => {
    expect(buildTypes([...timed, row([11], null)], items, rules).reduce((n, t) => n + t.rows.length, 0)).toBe(140);
  });
});
