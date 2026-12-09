import { describe, expect, it } from "vitest";
import type { ChampionBuild } from "@apex/schema";
import type { CustomRunes } from "@apex/lcu-core";
import { changedSteps, resolveSetup } from "./pickSetup";

const stat = { primaryStyleId: 8000, subStyleId: 8100, perkIds: [1, 2, 3, 4, 5, 6, 5008, 5008, 5011], games: 80, wins: 40 };
const build = { blocks: { types: [{ id: "t", games: 80, wins: 40, runePages: [stat, { ...stat, perkIds: [11, 12, 13, 14, 15, 16, 5008, 5008, 5011] }], spellPairs: [{ ids: [14, 4], games: 80, wins: 40 }] }], order: { common: ["t"], winrate: ["t"] } } } as unknown as ChampionBuild;
const custom: CustomRunes = { primaryStyleId: 8200, subStyleId: 8300, primary: [21, 22, 23, 24], secondary: [{ id: 35, row: 2 }, { id: 31, row: 1 }], shards: [5005, 5008, 5011] };

describe("custom rune page in the setup", () => {
  it("a complete custom page is what the import writes, without collected games", () => {
    const r = resolveSetup(build, { runePage: 1, customRunes: custom });
    expect(r.custom).toBe(true);
    expect(r.rune).toEqual({ primaryStyleId: 8200, subStyleId: 8300, perkIds: [21, 22, 23, 24, 31, 35, 5005, 5008, 5011], games: 0, wins: 0 });
  });
  it("an incomplete custom page changes nothing: the chosen collected page stays", () => {
    const r = resolveSetup(build, { runePage: 1, customRunes: { ...custom, primary: [21, null, 23, 24] } });
    expect(r.custom).toBeUndefined();
    expect(r.rune?.perkIds[0]).toBe(11);
  });
  it("a custom page is honoured even when no page has enough games", () => {
    expect(resolveSetup(build, { customRunes: custom }, 999).rune?.primaryStyleId).toBe(8200);
  });
});

describe("changedSteps with a custom rune page", () => {
  it("a complete custom page writes the runes only", () => expect(changedSteps({}, { customRunes: custom })).toEqual(["runes"]));
  it("a change of one custom rune writes the runes", () => expect(changedSteps({ customRunes: custom }, { customRunes: { ...custom, shards: [5007, 5008, 5011] } })).toEqual(["runes"]));
  it("steps towards a complete page (incomplete in between) write nothing", () => {
    const part = { ...custom, primary: [21, null, 23, 24] };
    expect(changedSteps({ customRunes: custom }, { customRunes: part })).toEqual([]);
    expect(changedSteps({ customRunes: part }, { customRunes: { ...part, primary: [21, 25, 23, 24] } })).toEqual(["runes"]);
  });
  it("back to the collected pages writes the runes again", () => expect(changedSteps({ customRunes: custom, runePage: 0 }, { runePage: 0 })).toEqual(["runes"]));
  it("a spell click with a custom page leaves the runes alone", () => expect(changedSteps({ customRunes: custom }, { customRunes: custom, spellPair: 1 })).toEqual(["spells"]));
});
