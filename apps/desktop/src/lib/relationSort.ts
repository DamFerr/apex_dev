import { sampleBadge } from "@apex/stats-core";
import type { LaneDiff } from "@apex/schema";
import { laneAt, type LaneMetric } from "./laneDiff";

/** Every sortable column of the Counters / Synergy table. `gold`, `cs` and `xp` read the lane lead at the minute picked with the 10 / 15 / 20 buttons. */
export type RelationSortKey = "champion" | "games" | "winRate" | "delta" | LaneMetric;
export type SortDir = "asc" | "desc";

/** What sorting needs from one table row (the panel adds these next to its own fields). */
export interface SortableRelation { name: string; games: number; winRate: number; delta: number; lane?: LaneDiff[] }

/** First click on a header: names read A to Z, every number starts with its biggest value. */
export const defaultDir = (key: RelationSortKey): SortDir => (key === "champion" ? "asc" : "desc");

/** Click on a header: the same column flips direction, another column starts in its default direction. */
export const nextSort = (cur: { key: RelationSortKey; dir: SortDir }, key: RelationSortKey): { key: RelationSortKey; dir: SortDir } =>
  cur.key === key ? { key, dir: cur.dir === "asc" ? "desc" : "asc" } : { key, dir: defaultDir(key) };

/** The value a column sorts by; undefined = this row has none (a lane lead no collected game reached at that minute). */
function sortValue(r: SortableRelation, key: RelationSortKey, minute: number): number | string | undefined {
  switch (key) {
    case "champion": return r.name;
    case "games": return r.games;
    case "winRate": return r.winRate;
    case "delta": return r.delta;
    default: return laneAt(r.lane, minute)?.[key];
  }
}

/** A new array sorted by one column. Rows without a value stay at the bottom in both directions; ties fall back to the champion name (A to Z). */
export function sortRelations<T extends SortableRelation>(rows: T[], key: RelationSortKey, dir: SortDir, minute: number): T[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, key, minute), y = sortValue(b, key, minute);
    if (x === undefined || y === undefined) { if (x !== y) return x === undefined ? 1 : -1; }
    else if (x !== y) return (typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number)) * sign;
    return a.name.localeCompare(b.name);
  });
}

/** The LOW DATA rule of the whole app (under 50 games), used by the "Hide low data" filter. */
export const isLowGames = (games: number): boolean => sampleBadge(games) === "low";
