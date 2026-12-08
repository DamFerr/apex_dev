import { describe, expect, it } from "vitest";
import { transformPairs } from "./ddragon";

const base = { gold: { total: 2250, purchasable: true } };
const unsold = { gold: { total: 2250, purchasable: false }, inStore: false };

describe("transformPairs reads every way Data Dragon marks a transform", () => {
  it("specialRecipe without ingredients", () => {
    expect([...transformPairs({ "1": base, "2": { ...unsold, specialRecipe: 1 } })]).toEqual([[2, 1]]);
  });
  it("only the base's `into`", () => {
    expect([...transformPairs({ "1": { ...base, into: ["2"] }, "2": unsold })]).toEqual([[2, 1]]);
  });
  it("ignores cheap bases (support quest) and real shop upgrades", () => {
    expect(transformPairs({ "1": { gold: { total: 400 } }, "2": { ...unsold, specialRecipe: 1 } }).size).toBe(0);
    expect(transformPairs({ "1": { ...base, into: ["2"] }, "2": { gold: { total: 3000, purchasable: true }, from: ["1"] } }).size).toBe(0);
  });
});
