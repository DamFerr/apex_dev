import { describe, expect, it } from "vitest";
import { buildBlocks, rulesFor } from "./buildView";
import type { BuildRow, ItemMeta } from "./build";
import type { ItemData } from "./itemRules";

type Item = ItemMeta & ItemData;
const items = new Map<number, Item>();
const add = (id: number, name: string, total: number, o: Partial<Item> = {}) => items.set(id, { name, total, hasUpgrade: false, base: total, purchasable: true, ...o });
add(1036, "Long Sword", 350); add(1001, "Boots", 300, { boots: true, tags: ["Boots"], hasUpgrade: true }); add(1055, "Doran's Blade", 450); add(2003, "Health Potion", 50, { tags: ["Consumable"] });
add(3020, "Sorcerer's Shoes", 1100, { boots: true, tags: ["Boots"], from: [1001] });
for (let i = 1; i <= 4; i++) add(4000 + i, `Legendary ${i}`, 3000, { from: [1036], tags: ["Damage"], stats: ["ad"] });
const row = (final: number[], buys: number[] | null, win = 1): BuildRow => ({ keystone: 8010, perks: null, items: JSON.stringify(final), spell1: 4, spell2: 14, win, duration: 1700, start: JSON.stringify([1055, 2003]), buys: buys ? JSON.stringify(buys) : null });

describe("buildBlocks: stats on the order (finished items only)", () => {
  const rows = [...Array.from({ length: 30 }, () => row([4001, 4002, 4003, 4004, 3020], [1036, 4001, 1036, 4002, 4003, 1001, 3020, 4004])), ...Array.from({ length: 10 }, () => row([4001, 4002, 4003, 4004], null, 0))];
  const steps = buildBlocks(rows, items).types[0]!.order!.steps;
  it("every finished item has games and wins of the type, no component has any", () => {
    expect(steps.filter((s) => s.kind === "item").every((s) => !!s.stat)).toBe(true);
    expect(steps.filter((s) => s.kind === "component").every((s) => s.stat === undefined)).toBe(true);
  });
  it("counts all games of the type that kept the item, and carries the item's WPA when there is one", () => {
    expect(steps.find((s) => s.id === 4001)!.stat).toMatchObject({ games: 40, wins: 30 });
    expect(steps.find((s) => s.id === 3020)!.stat).toMatchObject({ games: 30, wins: 30 });
    expect(steps.find((s) => s.id === 4001)!.stat).toHaveProperty("wpa");
  });
});
