import { describe, expect, it } from "vitest";
import { parseSpellInfo } from "./ddragon";

describe("parseSpellInfo", () => {
  it("reads description and cooldown by numeric spell id", () => {
    const m = parseSpellInfo({ data: {
      SummonerFlash: { key: "4", description: "Teleports your champion a short distance.", cooldownBurn: "300" },
      SummonerHeal: { key: "7", description: "Restores health to you and an ally.", cooldownBurn: "240" },
    } });
    expect(m.get(4)).toEqual({ description: "Teleports your champion a short distance.", cooldown: "300" });
    expect(m.get(7)?.cooldown).toBe("240");
  });
  it("leaves out the cooldown when it is 0 or missing, and skips entries without an id or description", () => {
    const m = parseSpellInfo({ data: { A: { key: "1", description: "x", cooldownBurn: "0" }, B: { key: "2", description: "y" }, C: { description: "no key" }, D: { key: "3" } } });
    expect(m.get(1)).toEqual({ description: "x", cooldown: undefined });
    expect(m.get(2)?.cooldown).toBeUndefined();
    expect([...m.keys()]).toEqual([1, 2]);
  });
  it("copes with junk", () => {
    expect(parseSpellInfo(null).size).toBe(0);
    expect(parseSpellInfo({}).size).toBe(0);
  });
});
