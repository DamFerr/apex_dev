import { describe, expect, it } from "vitest";
import { runeStats, type BuildRow, type ItemMeta } from "./build";
import { buildBlocks } from "./buildView";
import type { ItemData } from "./itemRules";

const row = (win: number, r = [8005, 8126, 8139, 8135, 8304, 8347], h = [5008, 5008, 5011]): BuildRow =>
  ({ perks: JSON.stringify({ p: 8000, s: 8300, r, h }), items: "[]", spell1: 4, spell2: 14, win });

describe("runeStats", () => {
  it("counts games and wins per rune, only over games with a full rune page", () => {
    const s = runeStats([row(1), row(0), row(1, [8008, 8126, 8139, 8135, 8304, 8347]), { ...row(1), perks: null }, { ...row(1), perks: "not json" }]);
    expect(s.games).toBe(3);
    expect(s.primary.find((x) => x.id === 8005)).toEqual({ id: 8005, games: 2, wins: 1 });
    expect(s.primary.find((x) => x.id === 8008)).toEqual({ id: 8008, games: 1, wins: 1 });
    expect(s.primary.find((x) => x.id === 8126)).toEqual({ id: 8126, games: 3, wins: 2 });
  });
  it("keeps primary and secondary picks of the same rune apart", () => {
    const s = runeStats([row(1), row(0, [8005, 8304, 8139, 8135, 8126, 8347])]);
    expect(s.primary.find((x) => x.id === 8126)).toEqual({ id: 8126, games: 1, wins: 1 });
    expect(s.secondary.find((x) => x.id === 8126)).toEqual({ id: 8126, games: 1, wins: 0 });
  });
  it("counts a shard per row, even when its id is offered in two rows", () => {
    const s = runeStats([row(1, undefined, [5008, 5008, 5011]), row(0, undefined, [5005, 5008, 5001])]);
    expect(s.shards[0]).toEqual([{ id: 5005, games: 1, wins: 0 }, { id: 5008, games: 1, wins: 1 }]);
    expect(s.shards[1]).toEqual([{ id: 5008, games: 2, wins: 1 }]);
    expect(s.shards[2].map((x) => x.id)).toEqual([5001, 5011]);
  });
  it("is empty without rune pages", () => {
    expect(runeStats([])).toEqual({ games: 0, primary: [], secondary: [], shards: [[], [], []] });
  });
  it("is sent with every build type of the build block", () => {
    const items = new Map<number, ItemMeta & ItemData>([1, 2, 3].map((i) => [4000 + i, { name: `Legendary ${i}`, total: 3000, base: 3000, hasUpgrade: false, purchasable: true, tags: ["Damage"], stats: ["ad"] }]));
    const types = buildBlocks(Array.from({ length: 30 }, (_, i) => ({ ...row(i % 2), items: "[4001,4002,4003]" })), items).types;
    expect(types).toHaveLength(1);
    expect(types[0]!.runeStats).toMatchObject({ games: 30 });
    expect(types[0]!.runeStats!.primary[0]).toEqual({ id: 8005, games: 30, wins: 15 });
  });
});
