import { describe, expect, it } from "vitest";
import { championHighlights, nextChampionSort, sortChampions, type ChampionRow } from "./championTable";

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
