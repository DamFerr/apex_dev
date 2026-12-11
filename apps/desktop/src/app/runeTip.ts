import { sampleBadge, shrink, wilson } from "@apex/stats-core";
import type { RuneStat, RuneStats } from "@apex/schema";

/** Which row of the rune page a rune sits in: primary tree, secondary tree, or one of the three shard rows. */
export type RuneRow = "primary" | "secondary" | 0 | 1 | 2;

const pc = (x: number, d = 1) => (x * 100).toFixed(d) + "%";

/** The stat line of one rune or shard (undefined = never picked in these games). Shard rows are separate because one shard id can be offered in two rows. */
export function runeStatOf(stats: RuneStats, row: RuneRow, id: number): RuneStat | undefined {
  const list = row === "primary" ? stats.primary : row === "secondary" ? stats.secondary : stats.shards[row];
  return list.find((r) => r.id === id);
}

/**
 * Tooltip (and screen reader) text for one rune: pick rate among the games with a full rune page, the Bayesian-shrunk win rate with the raw rate and
 * the 95% Wilson range, the games, and a low-data note under 50 games. Null without `runeStats` (old backend) or when no game has a rune page, so nothing is shown.
 */
export function runeTip(stats: RuneStats | undefined, row: RuneRow, id: number): string | null {
  if (!stats || stats.games <= 0) return null;
  const s = runeStatOf(stats, row, id);
  if (!s || s.games <= 0) return `Not picked in any of the ${stats.games.toLocaleString()} games with a full rune page`;
  const [lo, hi] = wilson(s.wins, s.games);
  const parts = [
    `Pick rate ${pc(s.games / stats.games)}`,
    `Win rate ${pc(shrink(s.wins, s.games, 0.5, 50))} (raw ${pc(s.wins / s.games)}, 95% range ${pc(lo, 0)}–${pc(hi, 0)})`,
    `${s.games.toLocaleString()} games`,
  ];
  if (sampleBadge(s.games) === "low") parts.push("Low data: few games, treat with caution");
  return parts.join(" · ");
}
