import { describe, expect, it } from "vitest";
import { customFromPage, customMissing, customPerkIds, pickPrimary, pickSecondary, pickShard, setPrimaryStyle, setSecondaryStyle, type CustomRunes, type RuneStyle } from "./runes";

const mk = (id: number, key: string): RuneStyle => ({ id, key, name: key, slots: [0, 1, 2, 3].map((r) => ({ runes: [0, 1, 2].map((i) => ({ id: id * 10 + r * 3 + i, name: "x" })) })) });
const styles = [mk(8000, "Precision"), mk(8100, "Domination"), mk(8200, "Sorcery")];
// primary Precision (row 0..3 first runes), secondary Domination rows 1 and 2, default shards
const page = { primaryStyleId: 8000, subStyleId: 8100, perkIds: [80000, 80003, 80006, 80009, 81003, 81006, 5008, 5008, 5011] };
const full = customFromPage(page, styles)!;

describe("customFromPage", () => {
  it("starts from a collected page, with the row of each secondary rune", () => {
    expect(full.secondary).toEqual([{ id: 81003, row: 1 }, { id: 81006, row: 2 }]);
    expect(customMissing(full)).toBe(0);
    expect(customPerkIds(full)).toEqual(page.perkIds);
  });
  it("is null for a page that does not fit the trees (stale data)", () => {
    expect(customFromPage({ ...page, perkIds: [...page.perkIds.slice(0, 4), 1, 2, 5008, 5008, 5011] }, styles)).toBeNull();
    expect(customFromPage({ ...page, subStyleId: 9999 }, styles)).toBeNull();
    expect(customFromPage({ ...page, perkIds: [1, 2] }, styles)).toBeNull();
  });
});

describe("primary tree", () => {
  it("changes the rune of one row only, and ignores a rune from another row or tree", () => {
    expect(customPerkIds(pickPrimary(full, styles, 1, 80004))!.slice(0, 4)).toEqual([80000, 80004, 80006, 80009]);
    expect(pickPrimary(full, styles, 1, 80006)).toBe(full);   // row 2 rune in row 1
    expect(pickPrimary(full, styles, 1, 81004)).toBe(full);   // other tree
    expect(pickPrimary(full, styles, 9, 80000)).toBe(full);
  });
  it("a new primary tree empties the 4 runes, so the page is incomplete until they are picked", () => {
    const c = setPrimaryStyle(full, styles, 8200);
    expect(c.primary).toEqual([null, null, null, null]);
    expect(customMissing(c)).toBe(4);
    expect(customPerkIds(c)).toBeNull();
    const done = [0, 1, 2, 3].reduce((x, row) => pickPrimary(x, styles, row, 82000 + row * 3), c);
    expect(customPerkIds(done)).toEqual([82000, 82003, 82006, 82009, 81003, 81006, 5008, 5008, 5011]);
  });
  it("choosing the secondary tree as primary swaps the trees and empties the secondary runes", () => {
    const c = setPrimaryStyle(full, styles, 8100);
    expect([c.primaryStyleId, c.subStyleId, c.secondary]).toEqual([8100, 8000, []]);
    expect(customMissing(c)).toBe(6);
  });
  it("ignores the same or an unknown tree", () => {
    expect(setPrimaryStyle(full, styles, 8000)).toBe(full);
    expect(setPrimaryStyle(full, styles, 1)).toBe(full);
  });
});

describe("secondary tree", () => {
  it("2 runes from different rows: a pick in a used row replaces that row", () => {
    const c = pickSecondary(full, styles, 81004);   // row 1 again
    expect(c.secondary).toEqual([{ id: 81006, row: 2 }, { id: 81004, row: 1 }]);
    expect(customPerkIds(c)!.slice(4, 6)).toEqual([81004, 81006]);   // written in row order
  });
  it("a third row drops the oldest pick", () => {
    const c = pickSecondary(full, styles, 81009);   // row 3
    expect(c.secondary).toEqual([{ id: 81006, row: 2 }, { id: 81009, row: 3 }]);
  });
  it("never accepts the keystone row or a rune of another tree", () => {
    expect(pickSecondary(full, styles, 81000)).toBe(full);
    expect(pickSecondary(full, styles, 82003)).toBe(full);
  });
  it("a new secondary tree empties it; the primary tree cannot be chosen", () => {
    const c = setSecondaryStyle(full, styles, 8200);
    expect(c.secondary).toEqual([]);
    expect(customMissing(c)).toBe(2);
    expect(customPerkIds(c)).toBeNull();
    expect(customPerkIds(pickSecondary(pickSecondary(c, styles, 82003), styles, 82006))!.slice(4, 6)).toEqual([82003, 82006]);
    expect(setSecondaryStyle(full, styles, 8000)).toBe(full);
  });
});

describe("shards", () => {
  it("only accepts a shard that belongs to its row", () => {
    expect(customPerkIds(pickShard(full, 0, 5005))!.slice(6)).toEqual([5005, 5008, 5011]);
    expect(pickShard(full, 0, 5011)).toBe(full);
    expect(pickShard(full, 5, 5008)).toBe(full);
  });
  it("an empty shard row keeps the page incomplete", () => {
    const c: CustomRunes = { ...full, shards: [5008, null, 5011] };
    expect(customMissing(c)).toBe(1);
    expect(customPerkIds(c)).toBeNull();
  });
});
