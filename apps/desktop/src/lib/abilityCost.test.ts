import { describe, expect, it } from "vitest";
import { abilityCost } from "./ddragon";

describe("abilityCost", () => {
  it("joins the ranks and the resource", () => {
    expect(abilityCost("55/60/65/70/75", "Mana", "Mana")).toBe("55 / 60 / 65 / 70 / 75 Mana");
    expect(abilityCost("50", " Energy", "Energy")).toBe("50 Energy");
  });
  it("uses the champion's resource when the type is a template", () => {
    expect(abilityCost("60", "{{ abilityresourcename }}", "Mana")).toBe("60 Mana");
    expect(abilityCost("40/45", "{{ abilityresourcename }}", "Energy")).toBe("40 / 45 Energy");
  });
  it("shows the number alone when no usable name is left", () => {
    expect(abilityCost("30", "{{ abilityresourcename }}", undefined)).toBe("30");
    expect(abilityCost("30", undefined, "{{ x }}")).toBe("30");
  });
  it("has no cost for 0, nothing, or a no-cost type", () => {
    expect(abilityCost("0", "Mana", "Mana")).toBeUndefined();
    expect(abilityCost(undefined, "Mana", "Mana")).toBeUndefined();
    expect(abilityCost("0/0/0", "No Cost", "None")).toBeUndefined();
    expect(abilityCost("30", "No Cost", "Mana")).toBeUndefined();
    expect(abilityCost("30", "{{ abilityresourcename }}", "None")).toBeUndefined();
  });
});
