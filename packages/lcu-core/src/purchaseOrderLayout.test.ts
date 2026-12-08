import { describe, expect, it } from "vitest";
import type { ChampionBuild } from "@apex/schema";
import { itemLayout } from "./pageBuild";
import { buildItemSet, buildItemSets } from "./items";

const it_ = (id: number) => ({ id, name: `I${id}`, games: 50, wins: 25 } as never);
const path = (...ids: number[]) => ({ items: ids.map((id) => ({ id, name: `I${id}`, count: 1 })), games: 30, wins: 15 });
const blocks = [{ name: "Boots", items: [it_(20), it_(21)] }, { name: "Situational", items: [it_(5), it_(30), it_(31)] }];
const finished = path(10, 20, 11, 12), full = path(1, 10, 2, 20, 11, 12);   // 1 and 2 are components, 20 the boots

describe("itemLayout with a purchase order", () => {
  it("uses the purchase order as the build order, and hides what it lists from the other groups", () => {
    const l = itemLayout({ itemBlocks: blocks, buildOrder: finished, purchaseOrder: full });
    expect(l.order?.items.map((i) => i.id)).toEqual([1, 10, 2, 20, 11, 12]);
    expect([l.order?.games, l.order?.wins]).toEqual([30, 15]);   // the numbers of the finished order
    expect(l.groups.find((g) => g.key === "Boots")?.items.map((i) => i.id)).toEqual([21]);
  });
  it("falls back to the finished order when the purchase order is missing, empty, or lacks a finished item", () => {
    for (const purchaseOrder of [undefined, null, path(), path(1, 10, 2, 20, 11)])
      expect(itemLayout({ itemBlocks: blocks, buildOrder: finished, purchaseOrder }).order?.items.map((i) => i.id)).toEqual([10, 20, 11, 12]);
  });
  it("falls back to the core path when there is no build order either, and uses the purchase order when only that exists", () => {
    expect(itemLayout({ itemBlocks: blocks, corePath: path(10, 11, 12) }).order?.items.map((i) => i.id)).toEqual([10, 11, 12]);
    expect(itemLayout({ itemBlocks: blocks, purchaseOrder: full }).order?.items.map((i) => i.id)).toEqual([1, 10, 2, 20, 11, 12]);
    expect(itemLayout({ itemBlocks: blocks }).order).toBeNull();
  });
  it("never repeats a starting item inside the order, but never drops a finished item either", () => {
    const l = itemLayout({ itemBlocks: blocks, startItems: path(1, 3), buildOrder: finished, purchaseOrder: full });
    expect(l.order?.items.map((i) => i.id)).toEqual([10, 2, 20, 11, 12]);
    const l2 = itemLayout({ itemBlocks: blocks, startItems: path(10), buildOrder: finished, purchaseOrder: full });
    expect(l2.order?.items.map((i) => i.id)).toContain(10);
  });
});

describe("item set import with a purchase order", () => {
  const build = { itemBlocks: blocks, startItems: path(3), buildOrder: finished, purchaseOrder: full };
  it("writes the purchase order as the Build order block, every item once across all blocks", () => {
    const set = buildItemSet(build, 103, "Ahri")!;
    const b = set.blocks.find((x) => x.type === "Build order")!;
    expect(b.items.map((i) => i.id)).toEqual(["1", "10", "2", "20", "11", "12"]);
    const all = set.blocks.flatMap((x) => x.items.map((i) => i.id));
    expect(new Set(all).size).toBe(all.length);
    expect(set.blocks.map((x) => x.type)).toEqual(["Starting items", "Build order", "Boots options", "Situational"]);
  });
  it("is unchanged for a build without a purchase order (old backend)", () => {
    const set = buildItemSet({ ...build, purchaseOrder: undefined }, 103, "Ahri")!;
    expect(set.blocks.find((x) => x.type === "Build order")!.items.map((i) => i.id)).toEqual(["10", "20", "11", "12"]);
  });
  it("gives every variant its own purchase order, not the champion's", () => {
    const v = (id: string, label: string, po: ReturnType<typeof path>) => ({ id, label, games: 40, wins: 20, build: { ...build, purchaseOrder: po } });
    const cb = { champion: "Ahri", role: null, games: 100, itemBlocks: blocks, runePages: [], keystones: [], spells: null, timelineGames: 40, skillOrder: null, startItems: null, corePath: null, minPathGames: 10, purchaseOrder: path(99, 98),
      variants: [v("ap", "AP", path(1, 10, 20, 11, 12)), v("tank", "Tank", path(2, 10, 20, 11, 12))] } as unknown as ChampionBuild;
    const sets = buildItemSets(cb, 103, "Ahri");
    const firsts = sets.map((s) => s.blocks.find((x) => x.type === "Build order")!.items[0]!.id).sort();
    expect(firsts).toEqual(["1", "2"]);
  });
  it("returns null only when there is nothing at all", () => {
    expect(buildItemSet({ itemBlocks: [] }, 103, "Ahri")).toBeNull();
    expect(buildItemSet({ itemBlocks: [], purchaseOrder: full }, 103, "Ahri")!.blocks[0]!.items).toHaveLength(6);
  });
});
