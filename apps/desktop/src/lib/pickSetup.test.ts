import { describe, expect, it } from "vitest";
import type { ChampionBuild } from "@apex/schema";
import { resolveSetup, changedSteps } from "./pickSetup";

const rune = (games: number, id: number) => ({ primaryStyleId: id, subStyleId: 8000, perkIds: [id], games, wins: Math.floor(games / 2) });
const pair = (games: number, a: number) => ({ ids: [a, 4], games, wins: Math.floor(games / 2) });
/** A build type of the build block: two rune pages and two spell pairs; `base` tells the types apart. */
const typ = (id: string, games: number, base: number) => ({ id, games, runePages: [rune(games, base), rune(5, base + 1)], spellPairs: [pair(games, 14), pair(3, 12)] });
const build = (multi?: boolean) => ({ blocks: { types: multi ? [typ("ap", 200, 10), typ("ad", 40, 20)] : [typ("only", 60, 1)], order: { common: [], winrate: [] } } }) as unknown as ChampionBuild;

describe("resolveSetup", () => {
  it("has nothing without a build or without a build block", () => {
    expect(resolveSetup(null, { runePage: 1 })).toEqual({ variantId: null, core: null, rune: null, spell: null });
    expect(resolveSetup({} as ChampionBuild)).toEqual({ variantId: null, core: null, rune: null, spell: null });
  });
  it("defaults to the top rune page and spell pair of the first type when they have enough games", () => {
    const r = resolveSetup(build());
    expect(r.rune?.primaryStyleId).toBe(1);
    expect(r.spell?.ids).toEqual([14, 4]);
    expect(r.variantId).toBe("only");
  });
  it("uses no data default below the minimum, but honours an explicit choice of a small sample", () => {
    const small = { blocks: { types: [typ("only", 4, 1)], order: { common: [], winrate: [] } } } as unknown as ChampionBuild;
    expect(resolveSetup(small).rune).toBeNull();
    expect(resolveSetup(small).spell).toBeNull();
    expect(resolveSetup(small, { runePage: 0, spellPair: 1 }).rune?.primaryStyleId).toBe(1);
    expect(resolveSetup(small, { runePage: 0, spellPair: 1 }).spell?.ids).toEqual([12, 4]);
  });
  it("picks the n-th page of the chosen build type", () => {
    const r = resolveSetup(build(true), { variantId: "ad", runePage: 1, spellPair: 1 });
    expect(r.variantId).toBe("ad");
    expect(r.rune?.primaryStyleId).toBe(21);
    expect(r.spell?.ids).toEqual([12, 4]);
  });
  it("falls back to the first build type and the defaults for unknown or out-of-range choices", () => {
    const r = resolveSetup(build(true), { variantId: "gone", runePage: 9, spellPair: -1 });
    expect(r.variantId).toBe("ap");
    expect(r.rune?.primaryStyleId).toBe(10);
    expect(r.spell?.ids).toEqual([14, 4]);
    expect(resolveSetup(build(), { runePage: 1.5 }).rune?.primaryStyleId).toBe(1);
  });
});

describe("changedSteps", () => {
  it("a rune click only touches runes, a spell click only spells", () => {
    expect(changedSteps({}, { runePage: 1 })).toEqual(["runes"]);
    expect(changedSteps({ runePage: 1 }, { runePage: 1, spellPair: 2 })).toEqual(["spells"]);
  });
  it("a new build type touches both (it resets the other choices)", () => expect(changedSteps({ variantId: "ap", runePage: 2 }, { variantId: "ad" })).toEqual(["runes", "spells"]));
  it("nothing changed, nothing to write", () => expect(changedSteps({ variantId: "ap", runePage: 1 }, { variantId: "ap", runePage: 1 })).toEqual([]));
});
