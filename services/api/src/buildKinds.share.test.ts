import { describe, expect, it } from "vitest";
import type { BuildRow, ItemMeta } from "./build";
import { buildGroups, MIN_BUILD_GAMES, MIN_BUILD_SHARE } from "./buildKinds";

const fin = (name: string, stats: string[]): ItemMeta => ({ name, total: 3000, hasUpgrade: false, stats });
const items = new Map<number, ItemMeta>([
  [1, fin("Test AD", ["ad"])], [4, fin("Test AD 2", ["ad"])], [5, fin("Test AD 3", ["ad"])],
  [2, fin("Test AP", ["ap"])], [3, fin("Test AP 2", ["ap"])], [21, fin("Banshee's Veil", ["ap", "mr"])],
]);
const row = (buys: number[], win = 1): BuildRow => ({ perks: null, items: JSON.stringify(buys), spell1: 4, spell2: 14, win, start: JSON.stringify([]), buys: JSON.stringify(buys) });
const many = (n: number, buys: number[]) => Array.from({ length: n }, () => row(buys));
const shown = (rows: BuildRow[]) => buildGroups(rows, items).map((g) => [g.label, g.games.length]);

describe("the share a build needs to be shown (Twitch ADC: AP 3.9%, Crit / On-Hit 4.5% were hidden at 5%)", () => {
  it("is 3% of the full-core games, and still at least 50 games", () => {
    expect(MIN_BUILD_SHARE).toBe(0.03);
    expect(MIN_BUILD_GAMES).toBe(50);
  });
  it("shows a build with 4% of the games next to a big one", () => {
    expect(shown([...many(1850, [2, 3, 21]), ...many(80, [1, 4, 5])])).toEqual([["AP", 1850], ["AD", 80]]);   // 80 of 1930 = 4.1%: cut at 5%, kept at 3%
  });
  it("still hides a build under 3%, even with 50 games or more", () => {
    expect(shown([...many(1900, [2, 3, 21]), ...many(50, [1, 4, 5])])).toEqual([["AP", 1900]]);                 // 50 of 1950 = 2.6%
  });
  it("still hides a build under 50 games, however large its share", () => {
    expect(shown([...many(300, [2, 3, 21]), ...many(40, [1, 4, 5])])).toEqual([["AP", 300]]);                   // 40 of 340 = 11.8%
  });
});
