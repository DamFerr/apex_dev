import { describe, expect, it } from "vitest";
import type { ChampionBuild } from "@apex/schema";
import { resolveSetup } from "./pickSetup";

const type = (id: string, rune: number) => ({ id, runePages: [{ games: 100, wins: 50, perkIds: [rune] }, { games: 3, wins: 2, perkIds: [rune + 1] }], spellPairs: [{ ids: [4, rune], games: 100, wins: 50 }] });
const build = { runePages: [], spells: null, blocks: { types: [type("bruiser", 10), type("ad", 20)] } } as unknown as ChampionBuild;

describe("resolveSetup with the build block", () => {
  it("writes the first (most common) type by default", () => {
    const r = resolveSetup(build);
    expect(r.variantId).toBe("bruiser"); expect(r.rune!.perkIds).toEqual([10]); expect(r.spell!.ids).toEqual([4, 10]);
  });
  it("writes the chosen type and rune page", () => {
    const r = resolveSetup(build, { variantId: "ad", runePage: 1 });
    expect(r.variantId).toBe("ad"); expect(r.rune!.perkIds).toEqual([21]); expect(r.spell!.ids).toEqual([4, 20]);
  });
});
