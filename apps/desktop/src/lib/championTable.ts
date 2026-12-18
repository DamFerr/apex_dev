import { shrink } from "@apex/stats-core";
import type { ChampionStatsEntry } from "@apex/schema";
import { sampleBadge } from "@apex/stats-core";
import { fmtLead, leadBand } from "./laneDiff";
import type { SortDir } from "./relationSort";

export type ChampionSortKey = "champion" | "games" | "winRate" | "kda" | "kp" | "damage" | "cs" | "gold15" | "form";
export interface ChampionRow extends ChampionStatsEntry { name: string }

/** Win rate pulled toward 50% for small samples (same rule as the rest of the app). */
export const adjustedWinRate = (r: ChampionStatsEntry) => shrink(r.wins, r.games, 0.5, 50);
/** (kills + assists) / deaths; a deathless record counts as infinite so it sorts on top. */
const kdaValue = (r: ChampionStatsEntry) => (r.deaths ? (r.kills + r.assists) / r.deaths : Infinity);
/** Share of the last (up to 5) games won. */
const formValue = (r: ChampionStatsEntry) => r.last.filter(Boolean).length / Math.max(1, r.last.length);

const VALUE: Record<Exclude<ChampionSortKey, "champion">, (r: ChampionStatsEntry) => number | null> = {
  games: (r) => r.games, winRate: adjustedWinRate, kda: kdaValue, kp: (r) => r.kp, damage: (r) => r.damagePerMin, cs: (r) => r.csPerMin, gold15: (r) => r.goldDiff15 ?? null, form: formValue,
};

export const nextChampionSort = (cur: { key: ChampionSortKey; dir: SortDir }, key: ChampionSortKey): { key: ChampionSortKey; dir: SortDir } =>
  cur.key === key ? { key, dir: cur.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "champion" ? "asc" : "desc" };

/** A new sorted array. Rows without a value stay last in both directions; ties: more games, then name. */
export function sortChampions(rows: readonly ChampionRow[], key: ChampionSortKey, dir: SortDir): ChampionRow[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (key === "champion") return a.name.localeCompare(b.name) * sign;
    const x = VALUE[key](a), y = VALUE[key](b);
    if (x !== y) {
      if (x === null) return 1;
      if (y === null) return -1;
      return (x < y ? -1 : 1) * sign;
    }
    return b.games - a.games || a.name.localeCompare(b.name);
  });
}

/** True when the backend sent the gold diff fields at all (an older backend does not): the column is only shown then. */
export const hasGoldDiff = (rows: readonly ChampionStatsEntry[]): boolean => rows.some((r) => r.timelineGames !== undefined);

/** The "Gold @15" cell: the signed average lead, its colour band and the games it rests on; null where no game of this champion has a stored timeline (shown as a dash, never 0). */
export function goldDiffCell(r: ChampionStatsEntry): { text: string; band: "good" | "bad" | "neutral"; games: number; low: boolean } | null {
  if (r.goldDiff15 == null || !r.timelineGames) return null;
  return { text: fmtLead("gold", r.goldDiff15), band: leadBand("gold", r.goldDiff15), games: r.timelineGames, low: sampleBadge(r.timelineGames) === "low" };
}

/** Tooltip and screen-reader text of that cell: what it is, how many of the games it covers, and that it is a correlation. */
export function goldDiffTitle(r: ChampionStatsEntry): string {
  const c = goldDiffCell(r);
  if (!c) return "No game of this champion has a stored timeline (only some games do), so there is no gold lead to show.";
  return `Average gold lead over the lane opponent at 15 min, from ${c.games} of ${r.games} games that have a stored timeline${c.low ? " (low data)" : ""}. A correlation with winning, not a cause.`;
}

/** Games a champion needs before it can be called the best or in form: one lucky game is not a highlight. */
export const HIGHLIGHT_MIN_GAMES = 3;

/** The three cards above the table; `best` and `form` are null when no champion has enough games. */
export function championHighlights(rows: readonly ChampionRow[]) {
  const enough = rows.filter((r) => r.games >= HIGHLIGHT_MIN_GAMES);
  return { played: sortChampions(rows, "games", "desc")[0] ?? null, best: sortChampions(enough, "winRate", "desc")[0] ?? null, form: sortChampions(enough, "form", "desc")[0] ?? null };
}

/** One line for the sync progress under the Champions table; null when nothing is running and nothing went wrong. Pure. */
export function syncLine(sync: { running: boolean; done: number; total: number; error?: string } | undefined): string | null {
  if (!sync) return null;
  if (sync.error) return "Could not load all games yet, trying again shortly.";
  if (!sync.running) return null;
  return sync.total > 0 ? `Loading season games: ${sync.done} of ${sync.total}` : "Looking for new games…";
}
