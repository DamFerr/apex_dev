import { describe, expect, it } from "vitest";
import { filterCandidates, parsePickable } from "./pickable";

describe("parsePickable", () => {
  it("turns a list of champion ids into a set", () => {
    expect(parsePickable([1, 22, 103])).toEqual(new Set([1, 22, 103]));
  });
  it("ignores junk entries and duplicates", () => {
    expect(parsePickable([1, "2", null, -5, 0, 1.5, 1, 7])).toEqual(new Set([1, 7]));
  });
  it("is unknown (null), not empty, for an empty list or anything that is not a list", () => {
    expect(parsePickable([])).toBeNull();
    expect(parsePickable(["a", null])).toBeNull();
    expect(parsePickable({ ids: [1] })).toBeNull();
    expect(parsePickable(undefined)).toBeNull();
  });
});

describe("filterCandidates", () => {
  const all = [1, 2, 3, 4];
  it("keeps only the pickable champions, in order, when the filter is on", () => {
    expect(filterCandidates(all, new Set([4, 2]), true)).toEqual([2, 4]);
  });
  it("keeps everyone when the filter is off or the list is unknown", () => {
    expect(filterCandidates(all, new Set([2]), false)).toEqual(all);
    expect(filterCandidates(all, null, true)).toEqual(all);
  });
});
