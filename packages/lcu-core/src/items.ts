import type { BlockItem, BuildBlockType, ChampionBuild } from "@apex/schema";
import { itemLayout, sortVariants, DEFAULT_VARIANT_SORT, type PageCore } from "./pageBuild";

/** An item set as the League client stores it (/lol-item-sets). */
export interface LcuItemSet {
  uid: string; title: string; type: "custom"; map: "any"; mode: "any"; startedFrom: "blank"; sortrank: number;
  associatedChampions: number[]; associatedMaps: number[]; preferredItemSlots: unknown[];
  blocks: { type: string; items: { id: string; count: number }[]; hideIfSummonerSpell: string; showIfSummonerSpell: string; minSummonerLevel: number; maxSummonerLevel: number }[];
}
/** Apex only ever creates, replaces or removes item sets whose title starts with this prefix (or whose uid starts with "apex-"). Your own sets are never touched. */
export const ITEM_SET_PREFIX = "Apex: ";
const SUMMONERS_RIFT = 11;

/**
 * The item set for one champion build, or null when it has no items. The blocks are exactly what the champion page shows, in the same order
 * (see `itemLayout`): Starting items, Build order (core items with the usual boots where they are bought), Boots options (the OTHER boots),
 * Situational, or Core items by popularity when there is no order. Every item appears once.
 * `variant` (AP / AD / Tank) makes the title and uid specific, so each variant is its own set.
 */
export function buildItemSet(build: Pick<PageCore, "itemBlocks"> & Partial<Pick<PageCore, "startItems" | "corePath" | "buildOrder">>, championKey: number, championName: string, variant?: { id: string; label: string }, sortrank = 1): LcuItemSet | null {
  const plain = { hideIfSummonerSpell: "", showIfSummonerSpell: "", minSummonerLevel: -1, maxSummonerLevel: -1 };
  const { start, order, groups } = itemLayout(build);
  const block = (type: string, items: { id: number; count: number }[]) => (items.length ? [{ type, items: items.map((i) => ({ id: String(i.id), count: i.count })), ...plain }] : []);
  const blocks = [...block("Starting items", start?.items ?? []), ...block("Build order", order?.items ?? []), ...groups.flatMap((g) => block(g.label, g.items.map((i) => ({ id: i.id, count: 1 }))))];
  if (!blocks.length) return null;
  return { uid: variant ? `apex-${championKey}-${variant.id}` : `apex-${championKey}`, title: `${ITEM_SET_PREFIX}${championName}${variant ? ` (${variant.label})` : ""}`.slice(0, 40), type: "custom", map: "any", mode: "any", startedFrom: "blank", sortrank,
    associatedChampions: [championKey], associatedMaps: [SUMMONERS_RIFT], preferredItemSlots: [], blocks };
}

/**
 * The item set of one build type of the build block (K.5b-2), laid out like the page: Starting items, Build order (the real purchase steps: components and
 * finished items, in the order they are bought), Then (or Core items when there is no order), Boots options, Situational. An item that is already in the
 * order or in an earlier block is not repeated. `suffix`: the champion has several types, so the title and uid carry the type (\"Apex: Ahri (AP)\").
 */
export function buildItemSetFromType(t: BuildBlockType, championKey: number, championName: string, suffix: boolean, sortrank = 1): LcuItemSet | null {
  const plain = { hideIfSummonerSpell: "", showIfSummonerSpell: "", minSummonerLevel: -1, maxSummonerLevel: -1 };
  const block = (type: string, items: { id: number; count: number }[]) => (items.length ? [{ type, items: items.map((i) => ({ id: String(i.id), count: i.count })), ...plain }] : []);
  const steps = t.order?.steps ?? [], seen = new Set(steps.map((x) => x.id));
  const more = (label: string, list: BlockItem[]) => block(label, list.filter((i) => !seen.has(i.id) && seen.add(i.id)).map((i) => ({ id: i.id, count: 1 })));
  const blocks = [...block("Starting items", t.starter?.items ?? []), ...block("Build order", steps),
    ...more(t.order ? "Then" : "Core items", t.items.rest), ...more("Boots options", t.items.bootsOptions), ...more("Situational", t.items.situational)];
  if (!blocks.length) return null;
  return { uid: suffix ? `apex-${championKey}-${t.id}` : `apex-${championKey}`, title: `${ITEM_SET_PREFIX}${championName}${suffix ? ` (${t.label})` : ""}`.slice(0, 40), type: "custom", map: "any", mode: "any", startedFrom: "blank", sortrank,
    associatedChampions: [championKey], associatedMaps: [SUMMONERS_RIFT], preferredItemSlots: [], blocks };
}

/** The sets to import for a champion: one per build type of the build block in the page's default (Common) order, or, from an old backend without `blocks`, one per old variant. */
export function buildItemSets(build: ChampionBuild, championKey: number, championName: string): LcuItemSet[] {
  const bb = build.blocks;
  if (bb?.types.length) {
    const ordered = bb.order.common.flatMap((id) => bb.types.find((t) => t.id === id) ?? []), types = ordered.length ? ordered : bb.types;
    return types.map((t, i) => buildItemSetFromType(t, championKey, championName, types.length > 1, i + 1)).filter((x): x is LcuItemSet => x !== null);
  }
  const variants = sortVariants(build, DEFAULT_VARIANT_SORT);
  const sets = variants.length ? variants.map((v, i) => buildItemSet(v.build, championKey, championName, { id: v.id, label: v.label }, i + 1)) : [buildItemSet(build, championKey, championName)];
  return sets.filter((s): s is LcuItemSet => s !== null);
}

/** Is this client item set one of Apex's? By title prefix, or by the uid Apex gives its sets (older Apex versions used both). */
export const isApexItemSet = (s: unknown): boolean => {
  const { title, uid } = s as { title?: unknown; uid?: unknown };
  return (typeof title === "string" && title.startsWith(ITEM_SET_PREFIX)) || (typeof uid === "string" && uid.startsWith("apex-"));
};

/**
 * The full list to write back to the client: every set that is not Apex's stays exactly as it is, and EVERY Apex set that was there (this champion's
 * earlier ones, other champions', old formats) is dropped, so after an import the only Apex sets are the ones just built: all the builds of the
 * current champion. Pass an empty `mine` to remove all Apex sets. The client replaces the whole list on write, so this must never drop a foreign set.
 */
export function mergeItemSets(existing: unknown[], mine: LcuItemSet | LcuItemSet[]): unknown[] {
  return [...existing.filter((s) => !isApexItemSet(s)), ...(Array.isArray(mine) ? mine : [mine])];
}
