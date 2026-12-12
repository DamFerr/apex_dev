import { describe, expect, it } from "vitest";
import type { RuneStats } from "@apex/schema";
import { runeParagraphs, runeStatOf, runeTip, runeTipData } from "./runeTip";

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

describe("runeTipData", () => {
  it("is null without runeStats or games", () => {
    expect(runeTipData(undefined, "primary", 8005)).toBeNull();
    expect(runeTipData({ ...stats, games: 0 }, "primary", 8005)).toBeNull();
  });
  it("gives the numbers of a picked rune", () => {
    const d = runeTipData(stats, "primary", 8005)!;
    expect(d.kind).toBe("picked");
    if (d.kind !== "picked") return;
    expect(d.pickRate).toBeCloseTo(0.6);
    expect(d.raw).toBeCloseTo(0.55);
    expect(d.games).toBe(600);
    expect(d.lo).toBeLessThan(d.raw);
    expect(d.hi).toBeGreaterThan(d.raw);
    expect(d.low).toBe(false);
  });
  it("flags low data and the unpicked", () => {
    expect(runeTipData(stats, "primary", 8010)).toMatchObject({ kind: "picked", low: true, games: 30 });
    expect(runeTipData(stats, 2, 5008)).toEqual({ kind: "unpicked", total: 1000 });
  });
});

describe("runeParagraphs", () => {
  it("is empty without text", () => {
    expect(runeParagraphs(undefined)).toEqual([]);
    expect(runeParagraphs("")).toEqual([]);
  });
  it("splits at line breaks and drops keyword and colour tags", () => {
    const t = "Hit a champion<br><br>Deals <lol-uikit-tooltipped-keyword key='x'><font color='#48C4B7'>adaptive damage</font></lol-uikit-tooltipped-keyword> to them.<hr><i>Cooldown: 4s</i>";
    expect(runeParagraphs(t)).toEqual(["Hit a champion", "Deals adaptive damage to them.", "Cooldown: 4s"]);
  });
  it("starts a paragraph for each list item", () => {
    expect(runeParagraphs("Gain:<ul><li>5 AD</li><li>10 AP</li></ul>")).toEqual(["Gain:", "• 5 AD", "• 10 AP"]);
  });
  it("decodes entities and collapses spaces, and never lets text turn into markup", () => {
    expect(runeParagraphs("15&nbsp;-&nbsp;160 &amp; more &#8211; <b>bold</b>")).toEqual(["15 - 160 & more – bold"]);
    expect(runeParagraphs("a &lt;b&gt;x&lt;/b&gt;")).toEqual(["a <b>x</b>"]);
  });
});
