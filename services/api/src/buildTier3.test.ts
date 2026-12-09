import { describe, expect, it } from "vitest";
import { buildBlock, withTier3Boots } from "./buildBlock";
import { buildBlocks } from "./buildView";
import type { BuildRow, ItemMeta } from "./build";
import { buildItemRules, type ItemData } from "./itemRules";

// Owner, Dec 9 2026: mid laners SEE the tier 3 boots; the order (item set, overlay) keeps the buyable tier 2 boots.
const I = (name: string, total: number, o: Partial<ItemData> = {}): ItemData => ({ name, total, base: total, purchasable: true, ...o });
const items = new Map<number, ItemData>([[1036, I("Long Sword", 350)], [1001, I("Boots", 300, { tags: ["Boots"] })], [3113, I("Glowing Mote", 250)],
  [3158, I("Ionian Boots", 900, { tags: ["Boots"], from: [1001, 3113], base: 350, into: [3159] })], [3159, I("Crimson Lucidity", 900, { tags: ["Boots"], from: [3158], base: 0, purchasable: false })],
  [3020, I("Sorcerer's Shoes", 1100, { tags: ["Boots"], from: [1001] })]]);
for (let i = 1; i <= 4; i++) items.set(4000 + i, I(`Legendary ${i}`, 3000, { from: [1036] }));
const rules = buildItemRules(items);
const buys = [1036, 4001, 1001, 3113, 3158, 1036, 4002, 4003];
const row = (final: number[]): BuildRow => ({ keystone: 1, perks: null, items: JSON.stringify(final), spell1: 4, spell2: 7, win: 1, buys: JSON.stringify(buys) });
const many = (n: number, f: () => BuildRow) => Array.from({ length: n }, f);
const T2 = [4001, 4002, 4003, 3158], T3 = [4001, 4002, 4003, 3159];

describe("tier 3 boots are only drawn, never bought (mid)", () => {
  it("the rules fold the tier 3 form into the tier 2 boots", () => { expect(rules.canonical(3159)).toBe(3158); });
  it("MID with tier 3 in most games: ids stay tier 2, shownId is tier 3 (slot and the boots step only)", () => {
    const o = buildBlock([...many(8, () => row(T3)), ...many(2, () => row(T2))], rules, undefined, "MID").order!;
    const slot = o.slots.find((s) => s.kind === "boots")!, step = o.steps.find((s) => s.slot === "boots" && s.kind === "item")!;
    expect(slot).toMatchObject({ id: 3158, shownId: 3159 }); expect(step).toMatchObject({ id: 3158, shownId: 3159 });
    expect(o.steps.filter((s) => s.shownId !== undefined)).toHaveLength(1);                 // components keep their own icons
    expect(o.steps.some((s) => s.id === 3159)).toBe(false); expect(o.slots.some((s) => s.id === 3159)).toBe(false);   // nothing buyable was swapped
  });
  it("only when tier 3 is kept in at least half of the games with these boots", () => {
    expect(buildBlock([...many(4, () => row(T3)), ...many(6, () => row(T2))], rules, undefined, "MID").order!.slots.find((s) => s.kind === "boots")!.shownId).toBeUndefined();
    expect(buildBlock([...many(5, () => row(T3)), ...many(5, () => row(T2))], rules, undefined, "MID").order!.slots.find((s) => s.kind === "boots")!.shownId).toBe(3159);
  });
  it("other roles and no role are unchanged", () => {
    for (const role of ["ADC", "TOP", null] as const) {
      const o = (role ? buildBlock(many(10, () => row(T3)), rules, undefined, role) : buildBlock(many(10, () => row(T3)), rules)).order!;
      expect(o.slots.concat(o.steps as never).some((s) => "shownId" in s)).toBe(false);
    }
  });
  it("no boots slot, nothing to show; the order is returned as it was", () => {
    const o = { slots: [{ id: 4001, kind: "legendary" as const }], steps: [], games: 1, wins: 1 };
    expect(withTier3Boots(o, many(3, () => row(T3)), rules)).toBe(o);
  });
  it("the API view names the drawn item, and keeps the buyable id", () => {
    const meta = new Map(items) as Map<number, ItemData & ItemMeta>;
    const o = buildBlocks(many(10, () => row(T3)), meta as never, "MID").types[0]!.order!;
    expect(o.slots.find((s) => s.kind === "boots")).toMatchObject({ id: 3158, shownId: 3159, name: "Crimson Lucidity" });
  });
});
