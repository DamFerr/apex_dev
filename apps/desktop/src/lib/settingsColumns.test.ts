import { describe, expect, it } from "vitest";
import { stacks } from "./settingsColumns";

const cards = [["a", 6], ["b", 2], ["c", 5], ["d", 2]].map(([key, weight]) => ({ key: key as string, weight: weight as number }));
const keys = (cols: { key: string }[][]) => cols.map((c) => c.map((x) => x.key).join(""));

describe("stacks", () => {
  it("one column keeps the DOM order", () => expect(keys(stacks(cards, 1))).toEqual(["abcd"]));
  it("puts each card in the shortest column so far, in order", () => expect(keys(stacks(cards, 2))).toEqual(["ad", "bc"]));
  it("never returns fewer than one column, and keeps empty columns when there are few cards", () => {
    expect(stacks(cards, 0)).toHaveLength(1);
    expect(keys(stacks(cards.slice(0, 2), 3))).toEqual(["a", "b", ""]);
  });
  it("does not depend on anything but the weights (same input, same columns)", () => expect(stacks(cards, 3)).toEqual(stacks(cards, 3)));
});
