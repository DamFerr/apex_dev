import { describe, expect, it } from "vitest";
import type { RuneStats } from "@apex/schema";
import { runeStatOf, runeTip } from "./runeTip";

const stats: RuneStats = {
  games: 1000,
  primary: [{ id: 8005, games: 600, wins: 330 }, { id: 8010, games: 30, wins: 10 }],
  secondary: [{ id: 8005, games: 100, wins: 40 }],
  shards: [[{ id: 5008, games: 900, wins: 480 }], [{ id: 5008, games: 50, wins: 25 }], []],
};

describe("runeTip", () => {
  it("is null without runeStats (old backend) or without games", () => {
    expect(runeTip(undefined, "primary", 8005)).toBeNull();
    expect(runeTip({ ...stats, games: 0 }, "primary", 8005)).toBeNull();
  });
  it("shows pick rate, shrunk win rate, raw rate, range and games", () => {
    const t = runeTip(stats, "primary", 8005)!;
    expect(t).toContain("Pick rate 60.0%");
    expect(t).toContain("raw 55.0%");
    expect(t).toContain("95% range");
    expect(t).toContain("600 games");
    expect(t).not.toContain("Low data");
  });
  it("shrinks the win rate toward 50%, never above the raw rate for a good sample", () => {
    const t = runeTip(stats, "primary", 8005)!;
    const adj = Number(/Win rate ([\d.]+)%/.exec(t)![1]);
    expect(adj).toBeGreaterThan(50);
    expect(adj).toBeLessThan(55);
  });
  it("flags under 50 games as low data", () => {
    expect(runeTip(stats, "primary", 8010)).toContain("Low data");
    expect(runeTip(stats, "primary", 8010)).toContain("30 games");
  });
  it("counts primary, secondary and each shard row apart", () => {
    expect(runeTip(stats, "secondary", 8005)).toContain("Pick rate 10.0%");
    expect(runeTip(stats, 0, 5008)).toContain("Pick rate 90.0%");
    expect(runeTip(stats, 1, 5008)).toContain("Pick rate 5.0%");
    expect(runeStatOf(stats, 2, 5008)).toBeUndefined();
  });
  it("says so for a rune nobody picked", () => {
    expect(runeTip(stats, 2, 5008)).toBe("Not picked in any of the 1,000 games with a full rune page");
  });
});
