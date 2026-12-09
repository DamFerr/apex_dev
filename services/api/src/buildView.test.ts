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

describe("buildBlocks (K.3)", () => {
  const rows = [...Array.from({ length: 30 }, () => row([4001, 4002, 4003, 4004, 3020], [1036, 4001, 1036, 4002, 4003, 1001, 3020, 4004])), ...Array.from({ length: 10 }, () => row([4001, 4002, 4003, 4004], null, 0))];
  const b = buildBlocks(rows, items);
  it("one build type here, with names on everything and all games counted", () => {
    expect(b.types).toHaveLength(1);
    const t = b.types[0]!;
    expect(t).toMatchObject({ games: 40, wins: 30, timelineGames: 30 });
    expect(t.order!.slots.map((s) => s.name)).toEqual(["Legendary 1", "Legendary 2", "Legendary 3", "Sorcerer's Shoes"]);   // core 3 + boots only
    expect(t.order!.steps.every((s) => !s.name.startsWith("#"))).toBe(true);
    expect(t.starter!.items.map((i) => i.name).sort()).toEqual(["Doran's Blade", "Health Potion"]);
    expect(t.items.rest).toEqual([]); expect(t.items.situational.map((i) => i.name)).toEqual(["Legendary 4"]);   // everything outside the core is situational
  });
  it("lists the type ids in both sort orders", () => { expect(b.order).toEqual({ common: ["ad"], winrate: ["ad"] }); });
  it("no games: no types (the endpoint then leaves `blocks` out)", () => { expect(buildBlocks([], items).types).toEqual([]); });
  it("builds the item rules once per item list", () => { expect(rulesFor(items)).toBe(rulesFor(items)); });
});
