import { describe, expect, it } from "vitest";
import { pickLate } from "./buildBlock";

// Items: 1 = Bloodthirster-like, 2 = Infinity-like, 3 = Guardian Angel-like (situational), 4 = Shieldbow-like.
describe("pickLate: the later items follow real purchase chains", () => {
  const games = [
    ...Array(10).fill([1, 2, 4]), ...Array(5).fill([2, 1, 4]), ...Array(6).fill([3, 1, 2]), ...Array(2).fill([1]),
  ];
  it("each item is the most common next buy among the games that followed the items chosen so far", () => {
    // first buy: item 1 in 12 games, 2 in 5, 3 in 6 -> 1; then among games containing 1: item 2 comes next in 21 games -> 2; then 4
    expect(pickLate(games, 3)).toEqual([1, 2, 4]);
  });
  it("a swapped purchase of an already chosen item still belongs to the same build", () => {
    // after [1]: pool = every game containing 1; next = first item not 1 -> 2 (10 + 5 + 6 games where 2 follows) beats 3 (6)
    const r = pickLate(games, 2); expect(r).toEqual([1, 2]);
  });
  it("a situational item that is never the common next buy stays out (Guardian Angel case)", () => {
    expect(pickLate(games, 3)).not.toContain(3);
  });
  it("stops early when no item has minGames games (thin sample), never pads", () => {
    expect(pickLate([[1, 2], [1, 3]], 3)).toEqual([1]);
    expect(pickLate([], 3)).toEqual([]);
  });
  it("count 0 gives nothing; equal counts pick the smaller id", () => {
    expect(pickLate(games, 0)).toEqual([]);
    expect(pickLate([[5], [5], [4], [4]], 1)).toEqual([4]);
  });
});
