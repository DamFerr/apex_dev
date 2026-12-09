import { describe, expect, it } from "vitest";
import { buildBlock } from "./buildBlock";
import type { BuildRow } from "./build";
import { buildItemRules, type ItemData } from "./itemRules";

// Shaped like the live list (items-report.txt): World Atlas and Runic Compass have NO `from` / `into`; only the quest items are built from Bounty of Worlds.
const I = (name: string, total: number, o: Partial<ItemData> = {}): ItemData => ({ name, total, base: total, purchasable: true, ...o });
const gold = { tags: ["Vision", "GoldPer", "Lane"] };
const items = new Map<number, ItemData>([
  [3501, I("Late A", 2500, { from: [3067], base: 1500 })], [3502, I("Late B", 2500, { from: [3067], base: 1500 })],
  [3865, I("World Atlas", 400, gold)], [3866, I("Runic Compass", 400, { ...gold, base: 400, purchasable: false })], [3867, I("Bounty of Worlds", 400, { ...gold, purchasable: false })],
  [3869, I("Celestial Opposition", 400, { ...gold, from: [3867], base: 0 })], [3876, I("Solstice Sleigh", 400, { ...gold, from: [3867], base: 0 })],
  [2003, I("Health Potion", 50, { tags: ["Consumable"] })],
  [3190, I("Locket", 2200, { from: [3067], base: 1400 })], [3109, I("Knight's Vow", 2300, { from: [3067], base: 1500 })], [3050, I("Zeke's", 2200, { from: [3067], base: 1400 })], [3067, I("Kindlegem", 800)],
]);
const rules = buildItemRules(items);
const BUYS = [3067, 3190, 3067, 3109, 3067, 3050];
const row = (buys: number[], final: number[]): BuildRow => ({ keystone: 1, perks: null, items: JSON.stringify(final), spell1: 4, spell2: 14, win: 1, buys: JSON.stringify(buys), start: "[2003,2003]" });
const FINAL = [3876, 3190, 3109, 3050];

describe("support quest line without purchase events", () => {
  it("finds the bought starting item by its fields", () => { expect(rules.questStarter).toBe(3865); expect(rules.isQuestLine(3867)).toBe(true); expect(rules.isQuestLine(2003)).toBe(false); });
  it("adds it to the start set, also for a game that never finished the quest", () => {
    const b = buildBlock([row(BUYS, FINAL), row(BUYS, [3865, 3190])], rules);
    expect(b.starter!.games).toBe(2);
    expect(b.starter!.items).toEqual([{ id: 2003, count: 2 }, { id: 3865, count: 1 }]);
  });
  it("leaves the start set of other roles alone", () => { expect(buildBlock([row(BUYS, [3190, 3109, 3050])], rules).starter!.items).toEqual([{ id: 2003, count: 2 }]); });
  it("gives the slot from the final inventory and its place from the few games that show it", () => {
    const o = buildBlock([row(BUYS, FINAL), row(BUYS, FINAL), row([3067, 3190, 3876, ...BUYS.slice(2)], FINAL)], rules).order!;
    expect(o.slots.map((s) => s.id)).toEqual([3190, 3876, 3109, 3050]);
    expect(o.games).toBe(3);
  });
  it("puts it last when no game shows when it came", () => { expect(buildBlock([row(BUYS, FINAL)], rules).order!.slots.at(-1)).toEqual({ id: 3876, kind: "support" }); });
  it("a support without boots (Yuumi) gets the core 3 + the support item (later items are situational)", () => {
    const buys = [...BUYS, 3501, 3502], final = [3876, 3190, 3109, 3050, 3501, 3502];
    const o = buildBlock([row(buys, final), row(buys, final), row(buys, final)], rules, undefined, "SUPPORT").order!;
    expect(o.slots).toHaveLength(4); expect(o.slots.filter((s) => s.kind === "legendary")).toHaveLength(3); expect(o.slots.some((s) => s.kind === "support")).toBe(true);
    expect(o.slots.some((s) => s.kind === "boots")).toBe(false);
  });
});
