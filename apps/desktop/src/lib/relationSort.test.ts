import { describe, expect, it } from "vitest";
import { defaultDir, isLowGames, nextSort, sortRelations, type SortableRelation } from "./relationSort";

const r = (name: string, games: number, winRate: number, delta: number, gold?: number): SortableRelation =>
  ({ name, games, winRate, delta, lane: gold === undefined ? undefined : [{ minute: 15, games: 20, gold, cs: 0, xp: 0 }] });
const rows = [r("Zoe", 84, 0.506, -5.1, -419), r("Neeko", 185, 0.469, -7.5, -144), r("Gragas", 29, 0.456, -8.4, 418), r("Kennen", 9, 0.539, -3.7)];
const names = (x: SortableRelation[]) => x.map((y) => y.name);

describe("sortRelations", () => {
  it("sorts text A to Z and Z to A", () => {
    expect(names(sortRelations(rows, "champion", "asc", 15))).toEqual(["Gragas", "Kennen", "Neeko", "Zoe"]);
    expect(names(sortRelations(rows, "champion", "desc", 15))).toEqual(["Zoe", "Neeko", "Kennen", "Gragas"]);
  });
  it("sorts numbers in both directions", () => {
    expect(names(sortRelations(rows, "games", "desc", 15))).toEqual(["Neeko", "Zoe", "Gragas", "Kennen"]);
    expect(names(sortRelations(rows, "delta", "asc", 15))).toEqual(["Gragas", "Neeko", "Zoe", "Kennen"]);
    expect(names(sortRelations(rows, "winRate", "asc", 15))[0]).toBe("Gragas");
  });
  it("keeps rows without a lane value at the bottom in both directions", () => {
    expect(names(sortRelations(rows, "gold", "desc", 15))).toEqual(["Gragas", "Neeko", "Zoe", "Kennen"]);
    expect(names(sortRelations(rows, "gold", "asc", 15))).toEqual(["Zoe", "Neeko", "Gragas", "Kennen"]);
  });
  it("reads the lane value of the chosen minute only", () => {
    expect(sortRelations(rows, "gold", "desc", 10).map((x) => x.name)).toEqual(["Gragas", "Kennen", "Neeko", "Zoe"]);
  });
  it("breaks ties by name and does not change the input", () => {
    const tie = [r("B", 10, 0.5, 1), r("A", 10, 0.5, 1)], before = [...tie];
    expect(names(sortRelations(tie, "games", "desc", 15))).toEqual(["A", "B"]);
    expect(tie).toEqual(before);
  });
});

describe("nextSort / defaultDir / isLowGames", () => {
  it("flips the same column, resets another", () => {
    expect(nextSort({ key: "games", dir: "desc" }, "games")).toEqual({ key: "games", dir: "asc" });
    expect(nextSort({ key: "games", dir: "asc" }, "champion")).toEqual({ key: "champion", dir: "asc" });
    expect(defaultDir("xp")).toBe("desc");
  });
  it("uses the app's under-50-games rule", () => { expect(isLowGames(49)).toBe(true); expect(isLowGames(50)).toBe(false); });
});
