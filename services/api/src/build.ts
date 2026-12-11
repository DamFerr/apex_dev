import type { ChampionBuild, KeystoneStat, ItemWpa, Role, RunePageStat, RuneStat, RuneStats, SkillOrderStat, SpellPairStat } from "@apex/schema";
import { itemWpa } from "@apex/stats-core";

/** One collected game of a champion (see Store.buildRows). */
export interface BuildRow { /** Keystone rune id: stored for every game, also those collected before full rune pages were. */ keystone?: number | null; perks: string | null; items: string; spell1: number | null; spell2: number | null; win: number; skills?: string | null; start?: string | null; buys?: string | null; /** Game length in seconds (needed for WPA). */ duration?: number }
export interface ItemMeta { name: string; total: number; hasUpgrade: boolean; boots?: boolean; /** Data Dragon item tags (SpellDamage, Damage, Armor ...), used to tell AP, AD and Tank builds apart. */ tags?: string[]; /** Short stat keys read from the Data Dragon description (see ddragon.ts `itemStats`): ad, ap, armor, mr, hp, as, crit, leth, hsp, onhit, active ... */ stats?: string[] }

const FLASH = 4;
/** A build-order path needs at least this many games that kept the same core items; below it no path is shown (an arbitrary pick of 1-2 games is worse than nothing). */
export const MIN_PATH_GAMES = 10;
/**
 * Support quest items. World Atlas, Runic Compass and Bounty of Worlds are the quest line (they transform into each other and end the game as
 * one of five free upgrades), so the item a support ends with costs little or nothing and used to fail the 2000-gold rule below. The five
 * upgrades are the support's real "completed item" and are found by NAME (normalised, so a different apostrophe or case does not matter),
 * because Data Dragon has no tag that says it. The quest line itself is never a finished item. If Riot renames one, add it here.
 */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
export const SUPPORT_UPGRADES = new Set(["Zaz'Zak's Realmspike", "Celestial Opposition", "Dream Maker", "Solstice Sleigh", "Bloodsong"].map(norm));
export const isSupportUpgrade = (it: ItemMeta | undefined): boolean => !!it && SUPPORT_UPGRADES.has(norm(it.name));
/** The one rule for a "finished" item (no boots, nothing it upgrades into, costs 2000+, or one of the five support upgrades). Core items, situational items, the champion Items table and the core path all use it, so they always agree. */
export const isFinished = (it: ItemMeta | undefined): it is ItemMeta => !!it && !it.boots && !it.hasUpgrade && (it.total >= 2000 || isSupportUpgrade(it));
/**
 * The one rule for boots. Boots come in three tiers (basic 300g, tier 2 around 900-1200g, tier 3 around 1850g), so a boots item that
 * "builds into" something is NOT unfinished: most players end the game in tier 2, which builds into tier 3. Only the basic tier (and
 * cheap boots-like items) is excluded, by cost. A final inventory holds one boots item, so tiers never double count.
 */
export const MIN_BOOTS_COST = 800;
export const isBoots = (it: ItemMeta | undefined): it is ItemMeta => !!it && !!it.boots && it.total >= MIN_BOOTS_COST;
/** How many rune pages, boots, core items and situational items are returned. */
export const LIMITS = { runePages: 3 } as const;

interface Tally { games: number; wins: number }
const bump = (m: Map<string, Tally>, key: string, win: number) => { const t = m.get(key) ?? { games: 0, wins: 0 }; t.games++; t.wins += win; m.set(key, t); };
/** Entries of a tally map, most games first. Ties are broken by key so results never change between runs. */
const ranked = (m: Map<string, Tally>) => [...m].sort((a, b) => b[1].games - a[1].games || (a[0] < b[0] ? -1 : 1));
/** The most common value among the given ones. */
function mode<T>(xs: T[]): T {
  const c = new Map<T, number>(); for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0][0];
}

interface Perks { p: number; s: number; r: number[]; h: number[] }
function parsePerks(json: string | null): Perks | null {
  if (!json) return null;
  try {
    const x = JSON.parse(json) as Perks;
    return Number.isInteger(x.p) && Number.isInteger(x.s) && x.r?.length === 6 && x.h?.length === 3 ? x : null;
  } catch { return null; }
}

/**
 * Rune pages: games are grouped into setups (primary tree + keystone + secondary tree). For each of the most played setups the page is
 * filled with the most common runes among that setup's games. Every part comes from real games, so the page is always valid:
 * the primary runes sit one per row (so each can be picked independently), the secondary pair is taken as the most common pair
 * (two runes from different rows, whichever they are) and the shards are one per row.
 * The win rate shown is that of the whole setup, never of an invented combination.
 */
export function runePages(rows: BuildRow[], limit: number = LIMITS.runePages): RunePageStat[] {
  const groups = new Map<string, { perks: Perks[]; wins: number }>();
  for (const row of rows) {
    const p = parsePerks(row.perks); if (!p) continue;
    const key = `${p.p}:${p.r[0]}:${p.s}`, g = groups.get(key) ?? { perks: [], wins: 0 };
    g.perks.push(p); g.wins += row.win; groups.set(key, g);
  }
  return [...groups].sort((a, b) => b[1].perks.length - a[1].perks.length || (a[0] < b[0] ? -1 : 1)).slice(0, limit).map(([, g]) => {
    const pair = mode(g.perks.map((p) => [...p.r.slice(4)].sort((a, b) => a - b).join(",")));
    return {
      primaryStyleId: g.perks[0].p, subStyleId: g.perks[0].s, games: g.perks.length, wins: g.wins,
      perkIds: [g.perks[0].r[0], ...[1, 2, 3].map((i) => mode(g.perks.map((p) => p.r[i]))), ...pair.split(",").map(Number), ...[0, 1, 2].map((i) => mode(g.perks.map((p) => p.h[i])))],
    };
  });
}

/** Per-rune games and wins over the games with a full rune page (see `RuneStats`). Most picked first. */
export function runeStats(rows: BuildRow[]): RuneStats {
  const primary = new Map<string, Tally>(), secondary = new Map<string, Tally>(), shards = [new Map<string, Tally>(), new Map<string, Tally>(), new Map<string, Tally>()];
  let games = 0;
  for (const row of rows) {
    const p = parsePerks(row.perks); if (!p) continue;
    games++;
    p.r.forEach((id, i) => bump(i < 4 ? primary : secondary, String(id), row.win));
    p.h.forEach((id, i) => bump(shards[i], String(id), row.win));
  }
  const list = (m: Map<string, Tally>): RuneStat[] => ranked(m).map(([id, t]) => ({ id: Number(id), games: t.games, wins: t.wins }));
  return { games, primary: list(primary), secondary: list(secondary), shards: [list(shards[0]), list(shards[1]), list(shards[2])] };
}

/** The most played summoner spell pairs (most played first), each with Flash on the second slot (the usual F key). */
export function spellPairs(rows: BuildRow[], limit = 2): SpellPairStat[] {
  const m = new Map<string, Tally>();
  for (const r of rows) if (r.spell1 && r.spell2 && r.spell1 !== r.spell2) bump(m, [r.spell1, r.spell2].sort((a, b) => a - b).join(","), r.win);
  return ranked(m).slice(0, limit).map(([key, t]) => {
    const ids = key.split(",").map(Number);
    if (ids[0] === FLASH) ids.reverse();
    return { ids: [ids[0], ids[1]] as [number, number], games: t.games, wins: t.wins };
  });
}

/** The most played keystones (stored for every game). Fallback for the Runes column when no game has a full rune page yet. */
export function keystoneStats(rows: BuildRow[], limit = 3): KeystoneStat[] {
  const m = new Map<string, Tally>();
  for (const r of rows) if (r.keystone) bump(m, String(r.keystone), r.win);
  return ranked(m).slice(0, limit).map(([id, t]) => ({ id: Number(id), games: t.games, wins: t.wins }));
}

const json = <T,>(s: string | null | undefined): T | null => { if (!s) return null; try { return JSON.parse(s) as T; } catch { return null; } };
const SKILL = ["Q", "W", "E", "R"];

/** Order in which Q, W and E reach rank 5 (never-maxed skills come last, by points spent). Needs at least 9 skill points, otherwise null. */
export function skillPriority(skills: number[]): string[] | null {
  if (skills.length < 9) return null;
  const n = [0, 0, 0, 0, 0], maxedAt: Record<number, number> = {};
  skills.forEach((s, i) => { n[s]++; if (s <= 3 && n[s] === 5) maxedAt[s] = i; });
  return [1, 2, 3].sort((a, b) => (maxedAt[a] ?? 99) - (maxedAt[b] ?? 99) || n[b] - n[a] || a - b).map((s) => SKILL[s - 1]);
}

/**
 * All 18 skill levels for display. Levels 1-9 are the real sequence; later levels are not observed per level, so they follow the rules of the game
 * and the max order: R at 11 and 16 (its third rank), otherwise the next skill of the max order that is not yet at rank 5. Always exactly 18 entries.
 */
export function skillGrid(levels: string[], max: string[]): string[] {
  const grid = levels.slice(0, 18), n: Record<string, number> = { Q: 0, W: 0, E: 0, R: 0 };
  for (const k of grid) n[k]++;
  for (let lvl = grid.length + 1; lvl <= 18; lvl++) {
    const room = (k: string) => n[k] < (k === "R" ? 3 : 5);
    const pick = (lvl === 6 || lvl === 11 || lvl === 16) && room("R") ? "R" : [...max, "Q", "W", "E", "R"].find(room) ?? "R";
    grid.push(pick); n[pick]++;
  }
  return grid;
}

/** Most played skill priority and, among games with it, the most common first 9 skill points (a real sequence, never a mix). */
export function skillOrder(rows: BuildRow[], minGames: number = MIN_PATH_GAMES): SkillOrderStat | null {
  const groups = new Map<string, { levels: string[]; wins: number }>();
  for (const r of rows) {
    const sk = json<number[]>(r.skills); if (!sk || sk.some((x) => !(x >= 1 && x <= 4))) continue;
    const pr = skillPriority(sk); if (!pr) continue;
    const g = groups.get(pr.join("")) ?? { levels: [], wins: 0 }; g.levels.push(sk.slice(0, 9).map((x) => SKILL[x - 1]).join("")); g.wins += r.win; groups.set(pr.join(""), g);
  }
  const top = [...groups].sort((a, b) => b[1].levels.length - a[1].levels.length || (a[0] < b[0] ? -1 : 1))[0]; if (!top || top[1].levels.length < minGames) return null; // a handful of games is a coin flip, not a usual order
  const max = top[0].split(""), levels = mode(top[1].levels).split("");
  return { max, levels, games: top[1].levels.length, wins: top[1].wins, grid: skillGrid(levels, max) };
}

/** A kind of boots is listed as an option only when it is at least this share of the games that ended with boots (the top two are always listed). */
export const MIN_BOOTS_OPTION_SHARE = 0.05;

/** Game length bands in minutes: under 20, 20-25, 25-30, 30-35, 35 and longer. */
export const lengthBand = (sec: number) => Math.min(4, Math.max(0, Math.floor(sec / 300) - 3));
/** Most finished items counted when comparing games (5 means 5 or 6). */
const MAX_FINISHED_BAND = 5;

/**
 * Win Probability Added for every boots and finished item the champion owned at the end of its games (see stats-core `itemWpa`).
 * Games are compared only with games of the same length band and the same number of finished items, which removes most of the
 * "winners and long games own more items" bias. Items are final inventories, so this is still a correlation. Rows without a game length are skipped.
 */
export function itemWpas(rows: BuildRow[], items: Map<number, ItemMeta>): Map<number, ItemWpa> {
  const totals = new Map<string, Tally>(), owned = new Map<number, Map<string, Tally>>();
  for (const r of rows) {
    if (!(r.duration && r.duration > 0)) continue;
    const ids = json<number[]>(r.items); if (!ids) continue;
    const set = new Set(ids), finished = [...set].filter((id) => isFinished(items.get(id))).length;
    const stratum = `${lengthBand(r.duration)}:${Math.min(finished, MAX_FINISHED_BAND)}`;
    bump(totals, stratum, r.win);
    for (const id of set) {
      const it = items.get(id); if (!(isBoots(it) || isFinished(it))) continue;
      const m = owned.get(id) ?? new Map<string, Tally>(); bump(m, stratum, r.win); owned.set(id, m);
    }
  }
  const out = new Map<number, ItemWpa>();
  for (const [id, m] of owned) {
    const strata = [...totals].map(([k, all]) => { const o = m.get(k) ?? { games: 0, wins: 0 }; return { owners: o, others: { games: all.games - o.games, wins: all.wins - o.wins } }; });
    const w = itemWpa(strata); out.set(id, { wpa: w.wpa, lo: w.lo, hi: w.hi, expected: w.expected });
  }
  return out;
}

/**
 * Boots that the final inventory does not show. Since the 2026 role quests the bot lane keeps its boots in a dedicated 7th slot, which games stored
 * before Apex read that slot lack (and a game whose slot is never reported still would). The timeline still shows the purchase, so when a game has
 * a timeline and no boots in its final inventory, the LAST boots bought count as the final boots. Games without a timeline cannot be repaired.
 * Idempotent, and a game that already has boots is returned as it is.
 */
export function repairBoots(r: BuildRow, items: Map<number, ItemMeta>): BuildRow {
  const final = json<number[]>(r.items), buys = json<number[]>(r.buys);
  if (!final || !buys || final.some((id) => isBoots(items.get(id)))) return r;
  const last = [...buys].reverse().find((id) => isBoots(items.get(id)));
  return last ? { ...r, items: JSON.stringify([...final, last]) } : r;
}

/** The totals of one champion and role. Everything shown about the build (runes, spells, skills, items, start, order) comes from `buildBlocks` (buildView.ts). */
export function computeBuild(champion: string, role: Role | null, rows: BuildRow[]): ChampionBuild {
  return { champion, role, games: rows.length, wins: rows.reduce((t, r) => t + r.win, 0) };
}
