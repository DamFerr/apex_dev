import { describe, expect, it } from "vitest";
import { habitShare, recommendBans, type DraftData } from "./index";

const world: DraftData = { strength: () => 0.5, tags: () => [], roles: () => ["MID"], synergy: () => 0, matchup: () => 0 };
const totals = { games: 20, roleGames: 10 };

describe("habitShare", () => {
  it("is 0 without a habit or without games", () => {
    expect(habitShare(undefined, totals)).toBe(0);
    expect(habitShare({ champion: 1, all: 5, role: 5 }, { games: 0, roleGames: 0 })).toBe(0);
  });
  it("counts bans in the current role double and stays within 0..1", () => {
    expect(habitShare({ champion: 1, all: 4, role: 4 }, totals)).toBeGreaterThan(habitShare({ champion: 1, all: 4, role: 0 }, totals));
    expect(habitShare({ champion: 1, all: 99, role: 99 }, totals)).toBe(1);
  });
});

describe("recommendBans with your ban habit", () => {
  it("puts what you usually ban first, even over a strong champion", () => {
    const strong: DraftData = { ...world, strength: (c) => (c === 3 ? 0.56 : 0.5) };
    const r = recommendBans("MID", [1, 2, 3], strong, [], { habit: { bans: [{ champion: 1, all: 6, role: 5 }], totals } });
    expect(r[0]).toMatchObject({ champion: 1, usual: 6, usualInRole: 5 });
    expect(r[1].champion).toBe(3);
  });
  it("prefers the ban you make in this role over one you make elsewhere", () => {
    const r = recommendBans("MID", [1, 2], world, [], { habit: { bans: [{ champion: 1, all: 5, role: 0 }, { champion: 2, all: 5, role: 5 }], totals } });
    expect(r.map((b) => b.champion)).toEqual([2, 1]);
  });
  it("keeps a usual ban that is not played in your role, but still skips taken ones", () => {
    const offRole: DraftData = { ...world, roles: (c) => (c === 7 ? ["TOP"] : ["MID"]) };
    const habit = { bans: [{ champion: 7, all: 4, role: 4 }], totals };
    expect(recommendBans("MID", [1, 7], offRole, [], { habit })[0].champion).toBe(7);
    expect(recommendBans("MID", [1, 7], offRole, [], { habit, exclude: new Set([7]) }).some((b) => b.champion === 7)).toBe(false);
  });
  it("changes nothing without a habit", () => {
    expect(recommendBans("MID", [1, 2], world, []).every((b) => b.usual === undefined)).toBe(true);
  });
});
