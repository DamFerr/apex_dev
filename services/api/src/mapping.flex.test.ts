import { describe, expect, it } from "vitest";
import { toFlexRank, toRank, toSummoner } from "./mapping";

const solo = { queueType: "RANKED_SOLO_5x5", tier: "EMERALD", rank: "III", leaguePoints: 27, wins: 122, losses: 96 };
const flex = { queueType: "RANKED_FLEX_SR", tier: "GOLD", rank: "IV", leaguePoints: 0, wins: 3, losses: 2 };

describe("flex rank and profile icon", () => {
  it("reads the Flex entry separately from Solo", () => {
    expect(toFlexRank([solo, flex])).toEqual({ tier: "GOLD", division: "IV", lp: 0, wins: 3, losses: 2 });
    expect(toRank([solo, flex])?.tier).toBe("EMERALD");
  });
  it("Flex is null when unranked there, and Solo-only entries do not leak into it", () => {
    expect(toFlexRank([solo])).toBeNull();
    expect(toFlexRank([])).toBeNull();
  });
  it("toSummoner carries flex and the icon id (icon omitted when Riot gives none)", () => {
    expect(toSummoner("a#1", 198, [solo, flex], 4568)).toMatchObject({ level: 198, iconId: 4568, flex: { tier: "GOLD" }, rank: { tier: "EMERALD" } });
    expect(toSummoner("a#1", 30, [])).toEqual({ riotId: "a#1", level: 30, rank: null, flex: null });
  });
});
