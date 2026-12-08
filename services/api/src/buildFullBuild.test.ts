import { describe, expect, it } from "vitest";
import { FULL_BUILD_SIZE, fullCore, MAX_ORDER_STEPS, purchaseOrder, recipeOrder, topComponents, type BuildRow, type ItemMeta } from "./build";
import { buildVariants, withShared } from "./buildKinds";

/** The blitz-style full build: five completed items + boots in the order they are bought, situational items under it, an order for every build. */
const fin = (name: string, stats: string[]): ItemMeta => ({ name, total: 3000, hasUpgrade: false, stats });
const items = new Map<number, ItemMeta>([
  [2, fin("Test AP", ["ap"])], [3, fin("Test AP 2", ["ap"])], [21, fin("Banshee's Veil", ["ap", "mr"])], [60, fin("Test AP 3", ["ap"])], [62, fin("Test AP 4", ["ap"])],
  [63, fin("Test AP 5", ["ap"])], [66, fin("Test AP 6", ["ap"])],
  [30, { name: "Sorcerer's Shoes", total: 1100, hasUpgrade: false, boots: true }],
  [40, { name: "Doran's Ring", total: 400, hasUpgrade: true }],
]);
/** `buys` = purchase order (a timeline game), `final` = what was owned at the end. Without `buys` the game has no timeline. */
const game = (final: number[], buys?: number[], win = 1): BuildRow => ({ perks: null, items: JSON.stringify(final), spell1: 4, spell2: 14, win, start: buys ? JSON.stringify([40]) : null, ...(buys ? { buys: JSON.stringify(buys) } : {}) });
const many = (n: number, make: (i: number) => BuildRow) => Array.from({ length: n }, (_, i) => make(i));
const ids = (l: { id: number }[] | undefined) => (l ?? []).map((i) => i.id);

describe("fullCore", () => {
  it("is five items: the anchor first, then the most kept items in the order they are bought", () => {
    const rows = many(30, () => game([2, 3, 21, 62, 60], [2, 3, 21, 60, 62]));   // slot order differs from the buy order on purpose
    expect(FULL_BUILD_SIZE).toBe(5);
    expect(fullCore(rows, items, [2, 3, 21])).toEqual([2, 3, 21, 60, 62]);
  });
  it("picks the 4th and 5th by how many games kept them, not by one odd game", () => {
    const rows = [...many(20, () => game([2, 3, 21, 60, 62], [2, 3, 21, 60, 62])), ...many(3, () => game([2, 3, 21, 60, 63], [2, 3, 21, 60, 63]))];
    expect(fullCore(rows, items, [2, 3, 21])).toEqual([2, 3, 21, 60, 62]);
  });
  it("always gives an order, also with no timeline at all: by how often the items are kept", () => {
    const rows = [...many(30, () => game([2, 3, 21, 62, 60])), ...many(10, () => game([2, 3, 21, 62, 66]))];   // 62 in all 40, 60 in 30, 66 in 10
    expect(fullCore(rows, items, [2, 3, 21])).toEqual([2, 3, 21, 62, 60]);
  });
  it("places an item by the timeline only when enough timeline games show it; the others follow, most kept first", () => {
    const rows = [...many(2, () => game([2, 3, 21, 60, 62], [2, 3, 21, 62, 60])), ...many(30, () => game([2, 3, 21, 60, 62]))];   // 2 timeline games: under MIN_PLACE_GAMES
    expect(fullCore(rows, items, [2, 3, 21])).toEqual([2, 3, 21, 60, 62]);   // tie on kept games: lower id first, the two timeline games do not decide
  });
  it("returns what exists when a build has fewer finished items than five", () => {
    expect(fullCore(many(20, () => game([2, 3, 21, 60], [2, 3, 21, 60])), items, [2, 3, 21])).toEqual([2, 3, 21, 60]);
  });
  it("never picks boots or sold items", () => {
    const rows = many(20, () => game([2, 3, 21, 60, 30], [2, 3, 21, 66, 60, 30]));   // 66 was bought and sold
    expect(fullCore(rows, items, [2, 3, 21])).toEqual([2, 3, 21, 60]);
  });
});

describe("buildVariants: the full build of one build", () => {
  const timeline = (n: number, final: number[], buys: number[]) => many(n, () => game(final, buys));

  it("lists five completed items plus the boots, in buy order, with the boots where they are bought", () => {
    const [v] = buildVariants("Ahri", "MID", timeline(60, [2, 30, 3, 21, 60, 62], [2, 30, 3, 21, 60, 62]), items);
    expect(ids(v!.build.corePath?.items)).toEqual([2, 3, 21, 60, 62]);
    expect(ids(v!.build.buildOrder?.items)).toEqual([2, 30, 3, 21, 60, 62]);   // boots after the first item, as the timeline shows
    const core = v!.build.itemBlocks.find((b) => b.name === "Core items");
    expect(ids(core?.items)).toEqual([2, 3, 21, 60, 62]); expect(core?.ordered).toBe(true);
  });

  it("still has an order (boots second) when the build has no timeline game", () => {
    const [v] = buildVariants("Ahri", "MID", many(60, () => game([2, 3, 21, 60, 62, 30])), items);
    expect(ids(v!.build.corePath?.items)).toEqual([2, 3, 21, 60, 62]);
    expect(ids(v!.build.buildOrder?.items)).toEqual([2, 30, 3, 21, 60, 62]);
    expect(v!.build.timelineGames).toBe(0);   // the page can tell the order is an estimate
  });

  it("Situational holds what players kept beyond the five, never a sold item and never an item of the core", () => {
    const rows = [
      ...timeline(40, [2, 30, 3, 21, 60, 62], [2, 30, 3, 21, 60, 62]),
      ...timeline(20, [2, 30, 3, 21, 60, 63], [2, 30, 3, 21, 60, 63]),                 // 63 is kept by 20 games
      ...timeline(10, [2, 30, 3, 21, 60, 62], [2, 30, 3, 21, 60, 62, 66]),            // 66 bought and sold: not situational
    ];
    const [v] = buildVariants("Ahri", "MID", rows, items), sit = v!.build.itemBlocks.find((b) => b.name === "Situational");
    expect(ids(v!.build.corePath?.items)).toEqual([2, 3, 21, 60, 62]);
    expect(ids(sit?.items)).toEqual([63]);
  });

  it("the games and wins of the build are unchanged by the longer core (they stay those of the three-item core)", () => {
    const [v] = buildVariants("Ahri", "MID", [...timeline(40, [2, 3, 21, 60, 62], [2, 3, 21, 60, 62]), ...timeline(20, [2, 3, 21, 60, 63], [2, 3, 21, 60, 63])], items);
    expect(v!.build.corePath?.games).toBe(60); expect(v!.games).toBe(60);
  });
});

describe("purchaseOrder with a five-item build", () => {
  it("is built from the games of the first three items, so a long build does not empty the sample", () => {
    // 12 games keep all five items; 20 keep only the first three plus other things. Under the old rule (all core items kept) the sample would be 12: still enough here,
    // but with 5 items real data has far fewer, so the sample must be the first three.
    const rows = [...many(8, () => game([2, 3, 21, 60, 62], [2, 3, 21, 60, 62])), ...many(20, () => game([2, 3, 21, 63, 66], [2, 3, 21, 63, 66]))];
    const order = { items: [2, 3, 21, 60, 62].map((id) => ({ id, name: items.get(id)!.name, count: 1 })), games: 28, wins: 28 };
    const p = purchaseOrder(rows, items, order);
    expect(p).not.toBeNull(); expect(p!.games).toBe(28);
    expect(ids(p!.items)).toEqual(expect.arrayContaining([2, 3, 21, 60, 62]));
  });
});

describe("withShared: every build is complete", () => {
  const start = { items: [{ id: 40, name: "Doran's Ring", count: 1 }], games: 30, wins: 15 };
  const skill = { max: ["Q", "W", "E"], levels: ["Q", "W", "E", "Q", "Q", "R", "Q", "W", "Q"], games: 30, wins: 15 } as never;
  const empty = { champion: "Ahri", role: "MID", games: 10, runePages: [], keystones: [], spells: null, itemBlocks: [], timelineGames: 0, skillOrder: null, startItems: null, corePath: null, minPathGames: 10 } as never as Parameters<typeof withShared>[0];
  const overall = { ...empty, startItems: start, skillOrder: skill, keystones: [{ id: 8112, games: 20, wins: 10 }], spells: { ids: [4, 14], games: 20, wins: 10 } } as never as Parameters<typeof withShared>[0];
  it("borrows what a build lacks from the overall data and says what", () => {
    const b = withShared(empty, overall);
    expect(b.startItems).toBe(start); expect(b.skillOrder).toBe((overall as { skillOrder: unknown }).skillOrder); expect(b.keystones.length).toBe(1); expect(b.spells).not.toBeNull();
    expect(b.shared).toEqual(["startItems", "skillOrder", "runes", "spells"]);
  });
  it("never replaces what the build has of its own, and adds no `shared` when nothing is borrowed", () => {
    const own = { ...overall, startItems: { ...start, games: 99 } } as never as Parameters<typeof withShared>[0];
    const b = withShared(own, overall);
    expect(b).toBe(own); expect(b.shared).toBeUndefined();
  });
});

describe("purchaseOrder shows every completed item with its components", () => {
  // five completed items, each built from two components: 15 steps, more than the old cap of 12
  const done = [2, 3, 21, 60, 62], comps = (i: number) => [100 + i * 2, 101 + i * 2];
  const withParts = new Map(items);
  done.forEach((id, i) => { withParts.set(id, { ...items.get(id)!, from: comps(i) }); for (const c of comps(i)) withParts.set(c, { name: `Part ${c}`, total: 500, hasUpgrade: true }); });
  it("keeps all 10 components and the 5 completed items, each component before the item it builds into", () => {
    const buys = done.flatMap((id, i) => [...comps(i), id]);
    const rows = many(30, () => game(done, buys));
    const order = { items: done.map((id) => ({ id, name: `x${id}`, count: 1 })), games: 30, wins: 30 };
    const p = ids(purchaseOrder(rows, withParts, order)?.items)!;
    expect(p).toHaveLength(15); expect(p).toEqual(buys);
    expect(MAX_ORDER_STEPS).toBeGreaterThanOrEqual(15);
  });
});

describe("every build has a build order: measured, or estimated from recipes", () => {
  const done = [2, 3, 21, 60, 62], comps = (i: number) => [100 + i * 2, 101 + i * 2];
  const withParts = new Map(items);
  done.forEach((id, i) => { withParts.set(id, { ...items.get(id)!, from: comps(i) }); for (const c of comps(i)) withParts.set(c, { name: `Part ${c}`, total: 500, hasUpgrade: true }); });
  const order = { items: done.map((id) => ({ id, name: `x${id}`, count: 1 })), games: 30, wins: 15 };

  it("recipeOrder puts each item's components before it, in the order of the completed items", () => {
    expect(ids(recipeOrder(order, withParts)?.items)).toEqual(done.flatMap((id, i) => [...comps(i), id]));
  });
  it("shares a component only once, and never lists a completed item as a component", () => {
    const shared = new Map(withParts); shared.set(3, { ...items.get(3)!, from: [100, 2] });   // 3 is built from Part 100 (also in 2's recipe) and from completed item 2
    const p = ids(recipeOrder({ ...order, items: order.items.slice(0, 2) }, shared)?.items)!;
    expect(p).toEqual([100, 101, 2, 3]);
  });
  it("keeps every completed item when over the step cap: the last items lose their components first", () => {
    const six = [2, 3, 21, 60, 62, 63]; const m = new Map(withParts);
    six.forEach((id, i) => { m.set(id, { ...items.get(id)!, from: [200 + i * 3, 201 + i * 3, 202 + i * 3] }); for (const c of [200 + i * 3, 201 + i * 3, 202 + i * 3]) m.set(c, { name: `P${c}`, total: 400, hasUpgrade: true }); });
    const p = ids(recipeOrder({ items: six.map((id) => ({ id, name: "x", count: 1 })), games: 1, wins: 0 }, m)?.items)!;
    expect(p.length).toBe(MAX_ORDER_STEPS); expect(six.every((id) => p.includes(id))).toBe(true); expect(p.slice(0, 4)).toEqual([200, 201, 202, 2]);
  });
  it("a build with no timeline gets an estimated purchase order, a build with timelines a measured one", () => {
    const noTl = buildVariants("Ahri", "MID", many(60, () => game([2, 3, 21, 60, 62, 30])), withParts)[0]!.build;
    expect(noTl.purchaseEstimated).toBe(true); expect(ids(noTl.purchaseOrder?.items)).toContain(100);
    const buys = [2, 30, 3, 21, 60, 62].flatMap((id) => (id === 30 ? [30] : [100 + 2 * done.indexOf(id), 101 + 2 * done.indexOf(id), id]));
    const tl = buildVariants("Ahri", "MID", many(60, () => game([2, 3, 21, 60, 62, 30], buys)), withParts)[0]!.build;
    expect(tl.purchaseEstimated).toBeUndefined(); expect(tl.purchaseOrder).not.toBeNull();
  });
});

describe("the build order shows the direct components of each item", () => {
  // basic parts 10 and 12, epic component 11 (built from 10), potion 13; X = epic 11 + basic 12; Y = basic 10 + basic 12 (no epic component); Z = potion + epic 11
  const m = new Map<number, ItemMeta>([
    [10, { name: "Basic A", total: 400, hasUpgrade: true }], [12, { name: "Basic B", total: 300, hasUpgrade: true }], [11, { name: "Epic", total: 900, hasUpgrade: true, from: [10] }],
    [13, { name: "Potion", total: 50, hasUpgrade: false, tags: ["Consumable"] }],
    [201, { name: "X", total: 3000, hasUpgrade: false, from: [11, 12] }], [202, { name: "Y", total: 3000, hasUpgrade: false, from: [10, 12] }], [203, { name: "Z", total: 3000, hasUpgrade: false, from: [13, 11] }],
  ]);
  const path = (...ids: number[]) => ({ items: ids.map((id) => ({ id, name: `i${id}`, count: 1 })), games: 20, wins: 10 });

  it("topComponents: every direct component, epic or basic, never consumables, never the parts inside an epic one", () => {
    expect(topComponents(201, m)).toEqual([11, 12]);    // the epic component AND the basic one that builds directly into X; Basic A is inside the epic one and stays out
    expect(topComponents(202, m)).toEqual([10, 12]);    // both basic parts are direct components
    expect(topComponents(203, m)).toEqual([11]);        // the potion is no component
    expect(topComponents(999, m)).toEqual([]);
  });
  it("estimated order: each completed item behind its direct components, a shared one only once", () => {
    expect(ids(recipeOrder(path(201, 202, 203), m)?.items)).toEqual([11, 12, 201, 10, 202, 203]);
  });
  it("measured order: the same steps, placed where the games buy them", () => {
    const buys = [10, 11, 201, 12, 202, 11, 203];   // 11 twice: a repeated purchase counts once
    const rows = many(30, () => game([201, 202, 203], buys));
    expect(ids(purchaseOrder(rows, m, path(201, 202, 203))?.items)).toEqual([10, 11, 12, 201, 202, 203]);   // 12 is shown for Y, and X is built from it too, so it moves before X (a part never comes after what it builds into)
  });
});
