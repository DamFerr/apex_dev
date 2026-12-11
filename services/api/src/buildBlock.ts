/**
 * K.2a: build engine part 1, pure. Input: the rows of ONE build type (one group of games of a champion and role) and the item rules (`itemRules.ts`).
 * Output: games / wins of the group, the starter set, and the build ORDER (first three legendary items + boots + support quest item, written as
 * the real purchase steps with the direct components of every item), then the LATER legendary items (4th to 6th)
 * in purchase order as plain items without components (the full build of the role: every item slot filled).
 *
 * Rules (PLAN.md section 8, K):
 *  - ORDER and STARTER come only from games WITH a timeline (`buys`): the inventory slot order of the other games is not purchase order.
 *  - Games, wins and the win rate of the group stay the games of the group (owner decision).
 *  - The order is a MODE (the most common ordered tuple), never an average of different builds.
 *  - Only items the player KEPT count (in the final inventory), so sold or misclicked purchases cannot decide the order. Upgrade forms count as their base.
 *  - Components are the DIRECT components only (one level); they are placed by their MEDIAN purchase position and never after the item they build.
 *    They are always shown, also when no game bought them as such. Rest items, boots options and situational items are K.2b.
 */
import type { ItemWpa, KeystoneStat, Role, RunePageStat, RuneStats, SkillOrderStat, SpellPairStat } from "@apex/schema";
import { keystoneStats, runePages, runeStats, skillOrder, spellPairs, type BuildRow } from "./build";
import { buildItems, ints, itemWpasByRules, keptItems, median, type BuildItems } from "./buildItems";
import type { ItemRules } from "./itemRules";

export const CORE_SIZE = 3;
/** Legendary items in the order after the core. Owner (Dec 9 2026): 0 = the order is the core 3 only (+ boots, support item); every other item is Situational.
 *  Raise it (max 3) to bring back the 4th to 6th items as plain items (K.8a to K.8c). */
export const MAX_LATE = 0;
/** A player has 6 item slots. The support quest item takes one; boots take one too, except in the bot lane, where they sit in the extra 7th slot (2026 role quests). */
export const ITEM_SLOTS = 6;
export const BOOTS_OUTSIDE_SLOTS: readonly Role[] = ["ADC", "SUPPORT"];
/** A later item must have been bought in at least this many timeline games (one stray game is not part of a build). */
export const MIN_LATE_GAMES = 2;
/** The boots slot / support quest item slot exists when the most common one is kept in at least this share of the timeline games. */
export const BOOTS_SLOT_SHARE = 0.5, SUPPORT_SLOT_SHARE = 0.5;
/** Owner, Dec 9 2026: in these roles the page DRAWS the tier 3 boots (the upgrade of the tier 2 boots), while the order keeps the tier 2 boots, which the item set can buy. */
export const TIER3_BOOTS_ROLES: readonly Role[] = ["MID"];
/** The tier 3 form is shown when it is kept in at least this share of the games that ended with that boots (any form). */
export const TIER3_SHARE = 0.5;

export interface StarterSet { items: { id: number; count: number }[]; games: number; wins: number }
export type SlotKind = "legendary" | "boots" | "support";
/** `shownId`: only for display (tier 3 boots of a mid laner); `id` stays the buyable tier 2 form that item sets and the overlay use. */
export interface OrderSlot { id: number; kind: SlotKind; shownId?: number }
/** One purchase of the order. `forId` is the slot item a component is bought for (null for the item itself). */
export interface PurchaseStep { id: number; count: number; kind: "component" | "item"; slot: SlotKind | null; forId: number | null; shownId?: number }
export interface BuildOrder {
  slots: OrderSlot[]; steps: PurchaseStep[];
  /** Games (and wins) that played exactly the winning tuple (same ordered core, boots position, support item). */
  games: number; wins: number;
}
export interface BuildBlock {
  games: number; wins: number;
  /** Games with a timeline: what starter and order are based on (the page shows it). */
  timelineGames: number;
  starter: StarterSet | null; order: BuildOrder | null;
  /** K.2b: rest items, boots options, situational items (all games of the group). */
  items: BuildItems;
  /** Existing functions on the group's games: summoner spell pairs, skill order, keystones, rune pages. */
  spellPairs: SpellPairStat[]; skillOrder: SkillOrderStat | null; keystones: KeystoneStat[]; runePages: RunePageStat[]; runeStats: RuneStats;
}

interface Played { win: number; core: number[]; /** Kept legendary items bought after the core, in purchase order. */ late: number[]; boots: number; bootsAt: number; quest: number; questAt: number; seq: number[]; start: number[] }

/** The key with the most games, then the most wins, then the smallest key (stable, so equal data gives equal output). */
function mode(tally: Map<string, { games: number; wins: number }>): [string, { games: number; wins: number }] | null {
  let best: [string, { games: number; wins: number }] | null = null;
  for (const e of tally) if (!best || e[1].games > best[1].games || (e[1].games === best[1].games && (e[1].wins > best[1].wins || (e[1].wins === best[1].wins && e[0] < best[0])))) best = e;
  return best;
}
const bump = (m: Map<string, { games: number; wins: number }>, k: string, win: number) => { const t = m.get(k) ?? m.set(k, { games: 0, wins: 0 }).get(k)!; t.games++; t.wins += win; };

/** One timeline game: the first three kept legendary items in purchase order, the kept boots and support quest item and where they came (how many core items were bought before). */
function play(row: BuildRow, rules: ItemRules): Played | null {
  const buys = ints(row.buys); if (!buys.length) return null;
  const kept = keptItems(row, rules), seq = buys.map(rules.canonical);
  const core: number[] = [];
  for (const id of seq) if (core.length < CORE_SIZE && rules.isLegendary(id) && kept.has(id) && !core.includes(id)) core.push(id);
  if (!core.length) return null;
  const late: number[] = [];
  for (const id of seq) if (rules.isLegendary(id) && kept.has(id) && !core.includes(id) && !late.includes(id)) late.push(id);
  const coreAt = core.map((id) => seq.indexOf(id));
  const first = (pred: (id: number) => boolean) => { const i = seq.findIndex((id) => pred(id) && kept.has(id)); return i < 0 ? { id: 0, at: -1 } : { id: seq[i]!, at: coreAt.filter((c) => c < i).length }; };
  const b = first(rules.isBoots);
  // Riot's timeline mostly has NO purchase event for the quest upgrade, so the item comes from the final inventory; its place only when the timeline shows it (-1: unknown).
  const quest = [...kept].find(rules.isQuestItem) ?? 0, qi = quest ? seq.indexOf(quest) : -1;
  const q = { id: quest, at: qi < 0 ? -1 : coreAt.filter((c) => c < qi).length };
  return { win: row.win, core, late, boots: b.id, bootsAt: b.at, quest: q.id, questAt: q.at, seq, start: ints(row.start).sort((a, b2) => a - b2) };
}

/**
 * The start set of one game. Riot's timeline has no purchase event for the support starting item (0 of 3000 stored Thresh games had it), so it is added
 * when the player ended with any stage of the quest line.
 */
function startOf(row: BuildRow, rules: ItemRules): number[] {
  const start = ints(row.start);
  if (rules.questStarter !== null && !start.some(rules.isQuestLine) && ints(row.items).some(rules.isQuestLine)) start.push(rules.questStarter);
  return start.sort((a, b) => a - b);
}

/** The most common EXACT start set (potions, wards, pets and support items included, as bought). */
function starterSet(games: { win: number; start: number[] }[]): StarterSet | null {
  const tally = new Map<string, { games: number; wins: number }>();
  for (const g of games) if (g.start.length) bump(tally, g.start.join(","), g.win);
  const top = mode(tally); if (!top) return null;
  const count = new Map<number, number>(); for (const id of top[0].split(",").map(Number)) count.set(id, (count.get(id) ?? 0) + 1);
  return { items: [...count].map(([id, c]) => ({ id, count: c })), games: top[1].games, wins: top[1].wins };
}

/**
 * Display only: the most common tier 3 form of the order's boots, when the games ended with it often enough (`TIER3_SHARE`). Never changes `id`:
 * tier 3 boots are an upgrade and cannot be bought, so the item set must keep the tier 2 boots. Games without boots in the final inventory (7th slot, old data)
 * use the last boots they bought, as `keptItems` does. Returns the order unchanged when there is nothing to show.
 */
export function withTier3Boots(order: BuildOrder, rows: BuildRow[], rules: ItemRules): BuildOrder {
  const main = order.slots.find((s) => s.kind === "boots"); if (!main) return order;
  const forms = new Map<number, number>(); let games = 0;
  for (const r of rows) {
    const bootsOf = (ids: number[]) => ids.filter((id) => rules.isBoots(rules.canonical(id)));
    const raw = bootsOf(ints(r.items)).length ? bootsOf(ints(r.items)) : bootsOf(ints(r.buys)).slice(-1);
    if (!raw.some((id) => rules.canonical(id) === main.id)) continue;
    games++; for (const id of raw) if (id !== main.id && rules.canonical(id) === main.id) forms.set(id, (forms.get(id) ?? 0) + 1);
  }
  const best = [...forms].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  if (!best || best[1] / games < TIER3_SHARE) return order;
  const shownId = best[0], isMain = (x: { id: number; kind?: string; slot?: string | null }) => x.id === main.id;
  return { ...order,
    slots: order.slots.map((s) => (s.kind === "boots" && isMain(s) ? { ...s, shownId } : s)),
    steps: order.steps.map((s) => (s.kind === "item" && s.slot === "boots" && isMain(s) ? { ...s, shownId } : s)) };
}

/**
 * The later items of one build as a chain (K.8b). `lates`: per game, the kept legendary items bought after the core, in purchase order.
 * Item N is the most common NEXT purchase among the games that contain every item chosen so far (in any order, so a swapped purchase still
 * counts as the same build), needing `minGames` of them. Games that ended before reaching an item simply do not vote for it. Ties: smaller id.
 * Result: up to `count` items in purchase order; shorter when the sample runs out. A later item that is only situational (rarely the next buy
 * of the common path, e.g. Guardian Angel) stays out and shows in the situational list.
 */
export function pickLate(lates: number[][], count: number, minGames = MIN_LATE_GAMES): number[] {
  const chosen: number[] = [];
  let pool = lates;
  while (chosen.length < count) {
    const tally = new Map<number, number>();
    for (const l of pool) { const next = l.find((id) => !chosen.includes(id)); if (next !== undefined) tally.set(next, (tally.get(next) ?? 0) + 1); }
    const best = [...tally].filter(([, n]) => n >= minGames).sort((x, y) => y[1] - x[1] || x[0] - y[0])[0];
    if (!best) break;
    chosen.push(best[0]);
    pool = pool.filter((l) => l.includes(best[0]));
  }
  return chosen;
}

function buildOrder(all: Played[], rules: ItemRules, role: Role | null): BuildOrder | null {
  // Full builds decide the order; shorter games (stomps, remakes) only count when no game has three kept legendary items.
  const full = all.filter((g) => g.core.length === CORE_SIZE), games = full.length ? full : all;
  const tally = new Map<string, { games: number; wins: number }>();
  for (const g of games) bump(tally, `${g.core.join(",")}|${g.bootsAt}|${g.quest}`, g.win);
  const top = mode(tally); if (!top) return null;
  const [coreKey, bootsAtKey] = top[0].split("|"), core = coreKey!.split(",").map(Number);

  // Boots and support quest item: the most common one over the timeline games, a slot only when kept in enough of them (boots: any pair; the support item: that item).
  // `share`: games with that one item; `anyShare`: games with any item of the kind (boots are split over several pairs, so the slot must not need one pair alone to reach the share).
  const commonOf = (pick: (g: Played) => number): { id: number; share: number; anyShare: number } | null => {
    const n = new Map<number, number>(); let any = 0; for (const g of games) if (pick(g)) { any++; n.set(pick(g), (n.get(pick(g)) ?? 0) + 1); }
    const best = [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]; return best ? { id: best[0], share: best[1] / games.length, anyShare: any / games.length } : null;
  };
  const boots = commonOf((g) => g.boots), quest = commonOf((g) => g.quest);
  const slots: { id: number; kind: SlotKind; rank: number }[] = core.map((id, i) => ({ id, kind: "legendary", rank: i }));
  // Position of an extra slot = the number of core items bought before it: the winning tuple's value for boots when it has them, else the median of the games.
  if (boots && boots.anyShare >= BOOTS_SLOT_SHARE) {     // K.8c: any boots count (Udyr: 3 pairs of 40%, 28%, 25% still means boots in most games)
    const at = Number(bootsAtKey) >= 0 ? Number(bootsAtKey) : median(games.filter((g) => g.boots === boots.id).map((g) => g.bootsAt));
    slots.push({ id: boots.id, kind: "boots", rank: at - 0.5 });
  }
  if (quest && quest.share >= SUPPORT_SLOT_SHARE) {
    const seen = games.filter((g) => g.quest === quest.id && g.questAt >= 0).map((g) => g.questAt);     // only games that show when
    slots.push({ id: quest.id, kind: "support", rank: (seen.length ? median(seen) : CORE_SIZE) - 0.5 });
  }

  // Components and purchase positions. The position of a purchase = its index among the purchases that matter (slot items and their direct components).
  const comps = new Map<number, { id: number; count: number }[]>(slots.map((s) => [s.id, rules.components(s.id)]));
  const relevant = new Set<number>(); for (const [id, cs] of comps) { relevant.add(id); cs.forEach((c) => relevant.add(c.id)); }
  const itemPos = new Map<number, number[]>(), compPos = new Map<string, number[]>();     // compPos key: `${parent}:${component}`
  for (const g of games) {
    const seq = g.seq.filter((id) => relevant.has(id)), used = new Set<number>();
    const at = slots.map((s) => ({ s, i: seq.indexOf(s.id) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i);
    for (const { s, i } of at) {
      (itemPos.get(s.id) ?? itemPos.set(s.id, []).get(s.id)!).push(i);
      for (const c of comps.get(s.id)!) {
        // The LATEST unused purchase before the parent belongs to it (the early Long Sword of a Phage is not the one of the next item).
        let j = i - 1; while (j >= 0 && (seq[j] !== c.id || used.has(j))) j--;
        if (j >= 0) { used.add(j); (compPos.get(`${s.id}:${c.id}`) ?? compPos.set(`${s.id}:${c.id}`, []).get(`${s.id}:${c.id}`)!).push(j); }
      }
    }
  }

  // Order of the slots is fixed by the winning tuple (rank); their keys only have to rise in that order.
  slots.sort((a, b) => a.rank - b.rank || (median(itemPos.get(a.id) ?? [0]) - median(itemPos.get(b.id) ?? [0])) || a.id - b.id);
  const entries: { key: number; seq: number; step: PurchaseStep }[] = []; let prev = -1, n = 0;
  for (const s of slots) {
    const key = Math.max(itemPos.has(s.id) ? median(itemPos.get(s.id)!) : prev + 1, prev + 1e-3); prev = key;
    for (const c of comps.get(s.id)!) {
      const p = compPos.get(`${s.id}:${c.id}`), base = p ? median(p) : key - 0.5;
      entries.push({ key: Math.min(base, key - 1e-3), seq: n++, step: { id: c.id, count: c.count, kind: "component", slot: s.kind, forId: s.id } });
    }
    entries.push({ key, seq: n++, step: { id: s.id, count: 1, kind: "item", slot: s.kind, forId: null } });
  }
  entries.sort((a, b) => a.key - b.key || a.seq - b.seq);
  // Later legendary items (K.8b): a real build, not a vote per item. Only timeline games say in which order items were bought.
  // The order is always the FULL build of the role: every slot of the inventory filled (6 legendary items for an ADC, 5 + boots for a mid laner,
  // 5 + the support item for a support without boots ...). Each later item is the most common next purchase among the games that
  // followed the items chosen so far (pickLate); a thin sample may leave the order shorter.
  const bootsTakeSlot = slots.some((s) => s.kind === "boots") && !(role && BOOTS_OUTSIDE_SLOTS.includes(role));
  const fullLegendary = ITEM_SLOTS - (slots.some((s) => s.kind === "support") ? 1 : 0) - (bootsTakeSlot ? 1 : 0);
  const lateCount = Math.max(0, Math.min(MAX_LATE, fullLegendary - CORE_SIZE));
  const late = pickLate(games.map((g) => g.late), lateCount);
  const slotList = [...slots.map(({ id, kind }) => ({ id, kind })), ...late.map((id) => ({ id, kind: "legendary" as SlotKind }))];
  const steps = [...entries.map((e) => e.step), ...late.map((id): PurchaseStep => ({ id, count: 1, kind: "item", slot: "legendary", forId: null }))];
  return { slots: slotList, steps, games: top[1].games, wins: top[1].wins };
}

/**
 * The build block of one build type from its rows. Starter and order are null without timeline games (never guessed from the inventory).
 * `wpas`: item WPA, best computed once over ALL games of the champion and role (a small build type alone is too noisy); default: this group's games.
 */
export function buildBlock(rows: BuildRow[], rules: ItemRules, wpas: Map<number, ItemWpa> = itemWpasByRules(rows, rules), role: Role | null = null): BuildBlock {
  const timeline = rows.map((r) => play(r, rules)).filter((g): g is Played => !!g), withBuys = rows.filter((r) => ints(r.buys).length);
  const base = buildOrder(timeline, rules, role), order = base && role && TIER3_BOOTS_ROLES.includes(role) ? withTier3Boots(base, rows, rules) : base;
  return {
    games: rows.length, wins: rows.reduce((a, r) => a + (r.win ? 1 : 0), 0), timelineGames: withBuys.length,
    starter: starterSet(withBuys.map((r) => ({ win: r.win, start: startOf(r, rules) }))),
    order, items: buildItems(rows, rules, order, wpas),
    spellPairs: spellPairs(rows), skillOrder: skillOrder(rows), keystones: keystoneStats(rows), runePages: runePages(rows), runeStats: runeStats(rows),
  };
}
