import { describe, expect, it } from "vitest";
import { isApexItemSet, ITEM_SET_PREFIX, mergeItemSets, type LcuItemSet } from "./items";

// Building the sets is tested in blockItemSets.test.ts; here only how they are merged into the client's list.
const set = (uid: string, title: string) => ({ uid, title, type: "custom", map: "any", mode: "any", startedFrom: "blank", sortrank: 1, associatedChampions: [103], associatedMaps: [11], preferredItemSlots: [], blocks: [] }) as LcuItemSet;

describe("mergeItemSets", () => {
  const mine = set("apex-103", "Apex: Ahri");
  const own = { uid: "u1", title: "My Ahri set" }, tricky = { uid: "u2", title: "apex: lowercase is not ours" };
  it("never touches sets that are not Apex's, even ones with similar titles", () => {
    const out = mergeItemSets([own, tricky], mine);
    expect(out).toContain(own); expect(out).toContain(tricky); expect(out).toContain(mine); expect(out).toHaveLength(3);
  });
  it("replaces this champion's earlier Apex set instead of adding a second one", () => {
    const old = { uid: "apex-103", title: "Apex: Ahri", blocks: ["old"] };
    const out = mergeItemSets([own, old], mine);
    expect(out).not.toContain(old); expect(out.filter((s) => (s as { uid: string }).uid === "apex-103")).toHaveLength(1);
  });
  it("replaces ALL of this champion's earlier Apex sets (plain and every variant) and the other champions' too", () => {
    const olds = [{ uid: "apex-103", title: "Apex: Ahri" }, { uid: "apex-103-AD", title: "Apex: Ahri (AD)" }, { uid: "apex-103-Tank", title: "Apex: Ahri (Tank)" }], other = { uid: "apex-1030", title: "Apex: Other" }, jinx = { uid: "apex-222", title: "Apex: Jinx" };
    const out = mergeItemSets([own, ...olds, other, jinx], [mine]);
    expect(out).toEqual([own, mine]);
  });
  it("writes several sets for one champion and keeps the others", () => {
    const a = { ...mine, uid: "apex-103-AP" }, b = { ...mine, uid: "apex-103-AD" };
    expect(mergeItemSets([own], [a, b])).toEqual([own, a, b]);
  });
  it("drops EVERY other Apex set (other champions, old formats): only the new sets stay, plus your own", () => {
    const apex = Array.from({ length: 40 }, (_, i) => ({ uid: `apex-${1000 + i}`, title: `${ITEM_SET_PREFIX}C${i}` })), oldFormat = { uid: "apex-77-AP", title: "Something else" };
    const out = mergeItemSets([own, ...apex, oldFormat], mine);
    expect(out).toEqual([own, mine]);
  });
  it("removes all Apex sets when there is nothing new to write", () => {
    expect(mergeItemSets([own, { uid: "apex-5", title: "Apex: Zed" }], [])).toEqual([own]);
  });
  it("tells Apex sets from foreign ones by title prefix or uid", () => {
    expect(isApexItemSet({ uid: "x", title: "Apex: Ahri" })).toBe(true);
    expect(isApexItemSet({ uid: "apex-1", title: "renamed" })).toBe(true);
    expect(isApexItemSet({ uid: "u1", title: "apex: lowercase" })).toBe(false);
    expect(isApexItemSet({ uid: "u1", title: "My set" })).toBe(false);
    expect(isApexItemSet({})).toBe(false);
  });
  it("works on an empty list", () => expect(mergeItemSets([], mine)).toEqual([mine]));
});
