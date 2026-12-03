import { describe, expect, it } from "vitest";
import { accountChange, riotIdFromMe } from "./index";

describe("riotIdFromMe", () => {
  it("joins game name and tag line", () => expect(riotIdFromMe({ gameName: "Hide on bush", tagLine: "KR1" })).toBe("Hide on bush#KR1"));
  it("trims and drops a leading # on the tag", () => expect(riotIdFromMe({ gameName: " Faker ", tagLine: "#EUW" })).toBe("Faker#EUW"));
  it("is null while signed out or half filled", () => {
    expect(riotIdFromMe(null)).toBeNull();
    expect(riotIdFromMe({})).toBeNull();
    expect(riotIdFromMe({ gameName: "Faker", tagLine: "" })).toBeNull();
    expect(riotIdFromMe({ gameName: "", tagLine: "EUW" })).toBeNull();
    expect(riotIdFromMe({ summonerId: 5, puuid: "x" })).toBeNull();
  });
});

describe("accountChange", () => {
  it("does nothing when nothing is detected", () => { expect(accountChange("A#EUW", null)).toBeNull(); expect(accountChange("", null)).toBeNull(); });
  it("saves the first account", () => expect(accountChange("", "A#EUW")).toBe("first"));
  it("ignores the same account in any letter case", () => expect(accountChange("a#euw", "A#EUW")).toBe("same"));
  it("switches when another account signs in", () => expect(accountChange("A#EUW", "B#EUW")).toBe("switched"));
});
