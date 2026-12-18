import { describe, expect, it } from "vitest";
import { championHighlights, goldDiffCell, goldDiffTitle, hasGoldDiff, nextChampionSort, sortChampions, type ChampionRow } from "./championTable";

const row = (name: string, games: number, wins: number, o: Partial<ChampionRow> = {}): ChampionRow =>
  ({ champion: name, name, games, wins, kills: 5, deaths: 5, assists: 5, kp: 0.5, damagePerMin: 500, csPerMin: 6, last: [true], ...o });

describe("championTable", () => {
  it("flips the same column and starts others in their default direction", () => {
    expect(nextChampionSort({ key: "games", dir: "desc" }, "games")).toEqual({ key: "games", dir: "asc" });
    expect(nextChampionSort({ key: "games", dir: "desc" }, "champion")).toEqual({ key: "champion", dir: "asc" });
  });
  it("keeps rows without KP last in both directions", () => {
    const rows = [row("A", 5, 2, { kp: null }), row("B", 5, 2, { kp: 0.4 }), row("C", 5, 2, { kp: 0.6 })];
    expect(sortChampions(rows, "kp", "desc").map((r) => r.name)).toEqual(["C", "B", "A"]);
    expect(sortChampions(rows, "kp", "asc").map((r) => r.name)).toEqual(["B", "C", "A"]);
  });
  it("does not call one lucky game the best", () => {
    const h = championHighlights([row("Lucky", 1, 1), row("Solid", 20, 13), row("Main", 30, 15)]);
    expect(h.best?.name).toBe("Solid");
    expect(h.played?.name).toBe("Main");
    expect(championHighlights([row("Lucky", 1, 1)]).best).toBeNull();
  });
});

describe("gold diff @15 column", () => {
  const gd = (name: string, v: number | null | undefined, n: number | undefined, games = 60) => row(name, games, 30, { goldDiff15: v, timelineGames: n });
  it("sorts by the lead and keeps champions without a timeline last in both directions", () => {
    const rows = [gd("None", null, 0), gd("Up", 420, 12), gd("Down", -300, 8), gd("Even", 10, 3)];
    expect(sortChampions(rows, "gold15", "desc").map((r) => r.name)).toEqual(["Up", "Even", "Down", "None"]);
    expect(sortChampions(rows, "gold15", "asc").map((r) => r.name)).toEqual(["Down", "Even", "Up", "None"]);
  });
  it("shows a signed lead, a colour band and the sample size; a dash (null) where there is no timeline", () => {
    expect(goldDiffCell(gd("A", 312.4, 60))).toEqual({ text: "+312", band: "good", games: 60, low: false });
    expect(goldDiffCell(gd("B", -45, 7))).toEqual({ text: "\u221245", band: "neutral", games: 7, low: true });
    expect(goldDiffCell(gd("C", null, 0))).toBeNull();
    expect(goldDiffCell(gd("D", undefined, undefined))).toBeNull();
  });
  it("says what the number is: games behind it, low data, correlation", () => {
    expect(goldDiffTitle(gd("B", -45, 7))).toMatch(/7 of 60 games.*low data.*correlation/);
    expect(goldDiffTitle(gd("C", null, 0))).toMatch(/No game/);
  });
  it("the column only exists when the backend sent the field", () => {
    expect(hasGoldDiff([gd("A", null, 0)])).toBe(true);
    expect(hasGoldDiff([gd("A", undefined, undefined)])).toBe(false);
  });
});

