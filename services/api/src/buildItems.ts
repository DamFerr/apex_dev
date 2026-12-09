/**
 * K.2b: build engine part 2, pure. The items of one build type that are NOT part of the order (`buildBlock.ts`): the remaining legendary items, the boots
 * options and the situational items, plus item WPA (rule based) and the Common / Win rate ordering of build types.
 *
 * Everything here comes from ALL games of the group (final inventory), because it needs no purchase order. Upgrade forms count as their base.
 */
import type { ItemWpa } from "@apex/schema";
import { itemWpa, wilson } from "@apex/stats-core";
import { lengthBand, MIN_BOOTS_OPTION_SHARE, type BuildRow } from "./build";
import type { BuildOrder } from "./buildBlock";
import type { ItemRules } from "./itemRules";

/** `MAX_REST_SLOTS` 0 (owner, Dec 9 2026): no "Then" row, every item outside the core order is Situational. */
export const MAX_REST_SLOTS = 0, MAX_BOOTS_OPTIONS = 4;
/** Situational items need at least this many games AND this share of the group's games (one stray game is not a choice). */
export const MIN_SITUATIONAL_GAMES = 2, SITUATIONAL_NOISE_SHARE = 0.01;
/** Most legendary items counted when comparing games in WPA (5 means 5 or 6), as in `build.ts`. */
const MAX_LEGENDARY_BAND = 5;

export interface ItemStat { id: number; games: number; wins: number; wpa?: ItemWpa }
export interface BuildItems {
  /** How many legendary items the group's games usually keep beyond what the order already shows (ADC 6 slots, support 4 ...). */
  restSlots: number;
  /** The most played legendary items outside the order, `restSlots` of them: no build path. */
  rest: ItemStat[];
  /** Boots other than the main boots of the order (all boots when the order has no boots slot). */
  bootsOptions: ItemStat[];
  /** Every other legendary item the games kept. */
  situational: ItemStat[];
}

export const ints = (s: string | null | undefined): number[] => { try { const v = JSON.parse(s ?? "null"); return Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : []; } catch { return []; } };
/** Lower median (deterministic for even counts). */
export const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]!; };

/**
 * The items a player ended with, upgrade forms folded into their base. Since the 2026 role quests the bot lane keeps its boots in a 7th slot that older stored
 * games lack: when a game has a timeline and no boots in the final inventory, the LAST boots bought count as the final boots (same repair as `repairBoots`).
 */
export function keptItems(row: BuildRow, rules: ItemRules): Set<number> {
  const kept = new Set(ints(row.items).map(rules.canonical));
  if (![...kept].some(rules.isBoots)) {
    const last = ints(row.buys).map(rules.canonical).reverse().find(rules.isBoots);
    if (last) kept.add(last);
  }
  return kept;
}

export type Tally = { games: number; wins: number };
const bump = <K>(m: Map<K, Tally>, k: K, win: number) => { const t = m.get(k) ?? m.set(k, { games: 0, wins: 0 }).get(k)!; t.games++; t.wins += win; };
const ranked = (m: Map<number, Tally>): [number, Tally][] => [...m].sort((a, b) => b[1].games - a[1].games || b[1].wins - a[1].wins || a[0] - b[0]);

/**
 * WPA of every legendary item and boots, by the rules (kept items, upgrade forms folded). Games are compared with games of the same length band and the
 * same number of legendary items, which removes most of the "winners and long games own more items" bias. Still a correlation. Rows without a duration are skipped.
 */
export function itemWpasByRules(rows: BuildRow[], rules: ItemRules): Map<number, ItemWpa> {
  const totals = new Map<string, Tally>(), owned = new Map<number, Map<string, Tally>>();
  for (const r of rows) {
    if (!(r.duration && r.duration > 0)) continue;
    const kept = keptItems(r, rules), counted = [...kept].filter((id) => rules.isLegendary(id) || rules.isBoots(id));
    const stratum = `${lengthBand(r.duration)}:${Math.min(counted.filter(rules.isLegendary).length, MAX_LEGENDARY_BAND)}`;
    bump(totals, stratum, r.win);
    for (const id of counted) { const m = owned.get(id) ?? new Map<string, Tally>(); bump(m, stratum, r.win); owned.set(id, m); }
  }
  const out = new Map<number, ItemWpa>();
  for (const [id, m] of owned) {
    const strata = [...totals].map(([k, all]) => { const o = m.get(k) ?? { games: 0, wins: 0 }; return { owners: o, others: { games: all.games - o.games, wins: all.wins - o.wins } }; });
    const w = itemWpa(strata); out.set(id, { wpa: w.wpa, lo: w.lo, hi: w.hi, expected: w.expected });
  }
  return out;
}

/** Games and wins of the group's games that kept each of `ids` (the same "kept" rule as the item lists, so a number here matches the lists). */
export function keptTallies(rows: BuildRow[], rules: ItemRules, ids: Iterable<number>): Map<number, Tally> {
  const want = new Set(ids), out = new Map<number, Tally>();
  for (const r of rows) for (const id of keptItems(r, rules)) if (want.has(id)) bump(out, id, r.win);
  return out;
}

/** Rest items, boots options and situational items of one group of games, next to the order (null when there is none: then nothing is shown by it). */
export function buildItems(rows: BuildRow[], rules: ItemRules, order: BuildOrder | null, wpas: Map<number, ItemWpa> = new Map()): BuildItems {
  const legendary = new Map<number, Tally>(), boots = new Map<number, Tally>(), counts: number[] = [];
  for (const r of rows) {
    const kept = [...keptItems(r, rules)], leg = kept.filter(rules.isLegendary);
    if (leg.length) counts.push(leg.length);
    leg.forEach((id) => bump(legendary, id, r.win)); kept.filter(rules.isBoots).forEach((id) => bump(boots, id, r.win));
  }
  const shown = new Set(order?.slots.map((s) => s.id) ?? []), shownLegendary = order?.slots.filter((s) => s.kind === "legendary").length ?? 0;
  const restSlots = counts.length ? Math.min(MAX_REST_SLOTS, Math.max(0, median(counts) - shownLegendary)) : 0;
  const stat = ([id, t]: [number, Tally]): ItemStat => ({ id, games: t.games, wins: t.wins, ...(wpas.has(id) ? { wpa: wpas.get(id) } : {}) });
  const others = ranked(legendary).filter(([id]) => !shown.has(id));
  const minGames = Math.max(MIN_SITUATIONAL_GAMES, Math.ceil(SITUATIONAL_NOISE_SHARE * rows.length));
  return {
    restSlots,
    rest: others.slice(0, restSlots).map(stat),
    situational: others.slice(restSlots).filter(([, t]) => t.games >= minGames).map(stat),
    bootsOptions: ranked(boots).filter(([id, t]) => !shown.has(id) && t.games / Math.max(1, rows.length) >= MIN_BOOTS_OPTION_SHARE).slice(0, MAX_BOOTS_OPTIONS).map(stat),
  };
}

export type BuildSort = "common" | "winrate";
/**
 * Build types in the order the page shows them. Common (default): most games first. Win rate: the LOWER end of the Wilson interval, so a type with 6 games
 * and 5 wins does not beat one with 400 games at 56% (a small sample is never ranked on its luck). Ties: more games first. Returns a new array.
 */
export function rankBuilds<T extends { games: number; wins: number }>(list: T[], sort: BuildSort = "common"): T[] {
  const key = (b: T) => (sort === "winrate" ? wilson(b.wins, b.games)[0] : b.games);
  return [...list].sort((a, b) => key(b) - key(a) || b.games - a.games);
}
