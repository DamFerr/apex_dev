import { describe, expect, it } from "vitest";
import type { BuildBlockType, ChampionBuild } from "@apex/schema";
import { buildItemSetFromType, buildItemSets, ITEM_SET_PREFIX } from "./items";
import { overlayBuild } from "./overlay";

const bi = (id: number) => ({ id, name: `i${id}`, games: 20, wins: 10 });
const step = (id: number, kind: "component" | "item" = "item", count = 1) => ({ id, name: `i${id}`, count, kind, slot: null, forId: null });
const type = (id: string, over: Partial<BuildBlockType> = {}): BuildBlockType => ({
  id, label: id.toUpperCase() as never, games: 100, wins: 50, timelineGames: 30,
  starter: { items: [{ id: 1056, name: "ring", count: 1 }, { id: 2003, name: "pot", count: 2 }], games: 20, wins: 10 },
  order: { slots: [{ id: 6655, name: "i6655", kind: "legendary" }, { id: 3020, name: "i3020", kind: "boots" }], steps: [step(1026, "component"), step(6655), step(3020)], games: 9, wins: 5 },
  items: { restSlots: 2, rest: [bi(3157), bi(6655)], bootsOptions: [bi(3020), bi(3047)], situational: [bi(3135), bi(3157)] },
  spellPairs: [], skillOrder: { max: ["Q", "W", "E"], levels: ["Q"], games: 5, wins: 3 } as never, keystones: [], runePages: [], ...over,
});
const blocks = (...t: BuildBlockType[]) => ({ types: t, order: { common: t.map((x) => x.id), winrate: t.map((x) => x.id).reverse() } });

describe("buildItemSetFromType", () => {
  it("lays out starter, real purchase steps, then the rest, boots options and situational, each item once", () => {
    const s = buildItemSetFromType(type("ap"), 103, "Ahri", false)!;
    expect(s.blocks.map((b) => b.type)).toEqual(["Starting items", "Build order", "Then", "Boots options", "Situational"]);
    expect(s.blocks[0]!.items).toEqual([{ id: "1056", count: 1 }, { id: "2003", count: 2 }]);
    expect(s.blocks[1]!.items.map((i) => i.id)).toEqual(["1026", "6655", "3020"]);   // component first, as bought
    expect(s.blocks[2]!.items.map((i) => i.id)).toEqual(["3157"]);                    // 6655 is in the order
    expect(s.blocks[3]!.items.map((i) => i.id)).toEqual(["3047"]);                    // 3020 is in the order
    expect(s.blocks[4]!.items.map((i) => i.id)).toEqual(["3135"]);                    // 3157 is already in Then
  });
  it("calls the rest Core items when there is no order, and has no order block", () => {
    const s = buildItemSetFromType(type("ap", { order: null, starter: null }), 103, "Ahri", false)!;
    expect(s.blocks.map((b) => b.type)).toEqual(["Core items", "Boots options", "Situational"]);
  });
  it("is null with nothing to show", () => expect(buildItemSetFromType(type("ap", { order: null, starter: null, items: { restSlots: 0, rest: [], bootsOptions: [], situational: [] } }), 1, "X", false)).toBeNull());
  it("tags the title and uid with the type only when there are several", () => {
    expect(buildItemSetFromType(type("ap"), 103, "Ahri", false)).toMatchObject({ uid: "apex-103", title: `${ITEM_SET_PREFIX}Ahri` });
    expect(buildItemSetFromType(type("ap"), 103, "Ahri", true, 2)).toMatchObject({ uid: "apex-103-ap", title: `${ITEM_SET_PREFIX}Ahri (AP)`, sortrank: 2, associatedChampions: [103], associatedMaps: [11] });
  });
});

describe("buildItemSets from the build block", () => {
  it("one set per build type, in the Common order", () => {
    const b = { blocks: { types: [type("ap"), type("ad")], order: { common: ["ad", "ap"], winrate: [] } } } as unknown as ChampionBuild;
    expect(buildItemSets(b, 103, "Ahri").map((s) => [s.uid, s.sortrank])).toEqual([["apex-103-ad", 1], ["apex-103-ap", 2]]);
  });
  it("one untagged set for a champion with a single type", () => {
    expect(buildItemSets({ blocks: blocks(type("ap")) } as unknown as ChampionBuild, 103, "Ahri").map((s) => s.uid)).toEqual(["apex-103"]);
  });
  it("still builds old-format sets from an old backend without blocks", () => {
    const old = { itemBlocks: [{ name: "Core items", items: [bi(3157)] }] } as unknown as ChampionBuild;
    expect(buildItemSets(old, 1, "X").map((s) => s.blocks[0]!.type)).toEqual(["Core items"]);
  });
});

describe("overlayBuild", () => {
  it("shows the first type of the Common order: skills, start set and the ordered finished items", () => {
    const b = { blocks: { types: [type("ap"), type("ad", { skillOrder: null })], order: { common: ["ad", "ap"], winrate: [] } } } as unknown as ChampionBuild;
    expect(overlayBuild(b)).toMatchObject({ skillOrder: null, items: [{ id: 6655 }, { id: 3020 }], start: [{ id: 1056 }, { id: 2003, count: 2 }] });
  });
  it("without an order shows only the usual boots", () => expect(overlayBuild({ blocks: blocks(type("ap", { order: null })) })!.items).toEqual([{ id: 3020, name: "i3020" }]));
  it("is null without a build block", () => { expect(overlayBuild(null)).toBeNull(); expect(overlayBuild({})).toBeNull(); expect(overlayBuild({ blocks: { types: [], order: { common: [], winrate: [] } } })).toBeNull(); });
});
