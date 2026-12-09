import { describe, expect, it } from "vitest";
import { buildBlock } from "./buildBlock";
import type { BuildRow } from "./build";
import { buildItemRules, type ItemData } from "./itemRules";

const I = (name: string, total: number, o: Partial<ItemData> = {}): ItemData => ({ name, total, base: total, purchasable: true, ...o });
const items = new Map<number, ItemData>([[1036, I("Long Sword", 350)], [1001, I("Boots", 300, { tags: ["Boots"] })],
  [3158, I("Ionian Boots", 900, { tags: ["Boots"], from: [1001] })], [3047, I("Tabi", 1100, { tags: ["Boots"], from: [1001] })], [3111, I("Mercury", 1100, { tags: ["Boots"], from: [1001] })]]);
for (let i = 1; i <= 4; i++) items.set(4000 + i, I(`Legendary ${i}`, 3000, { from: [1036] }));
const rules = buildItemRules(items);
const game = (boots: number | null): BuildRow => {
  const buys = [1036, 4001, ...(boots ? [boots] : []), 4002, 4003, 4004];
  return { keystone: 1, perks: null, items: JSON.stringify([4001, 4002, 4003, 4004, ...(boots ? [boots] : [])]), spell1: 4, spell2: 7, win: 1, buys: JSON.stringify(buys) } as BuildRow;
};
const many = (n: number, b: number | null) => Array.from({ length: n }, () => game(b));

describe("boots slot (K.8c): boots split over several pairs", () => {
  it("shows the most common pair when boots are kept in most games, even if no pair alone reaches half", () => {
    const rows = [...many(12, 3158), ...many(10, 3047), ...many(8, 3111), ...many(10, null)];     // 30 of 40 games with boots, best pair 12/40 = 30%
    const b = buildBlock(rows, rules);
    expect(b.order!.slots.find((s) => s.kind === "boots")?.id).toBe(3158);
  });
  it("no boots slot when boots are kept in fewer than half of the games", () => {
    const b = buildBlock([...many(8, 3158), ...many(6, 3047), ...many(26, null)], rules);
    expect(b.order!.slots.some((s) => s.kind === "boots")).toBe(false);
  });
});
