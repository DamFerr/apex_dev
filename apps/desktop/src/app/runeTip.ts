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

/** The numbers behind one rune's tooltip. `unpicked`: nobody in these games took it. */
export type RuneTipData =
  | { kind: "picked"; pickRate: number; wr: number; raw: number; lo: number; hi: number; games: number; low: boolean }
  | { kind: "unpicked"; total: number };

/** Pick rate among the games with a full rune page, Bayesian-shrunk win rate, raw rate, 95% Wilson range and games. Null without `runeStats` (old backend) or when no game has a rune page. */
export function runeTipData(stats: RuneStats | undefined, row: RuneRow, id: number): RuneTipData | null {
  if (!stats || stats.games <= 0) return null;
  const s = runeStatOf(stats, row, id);
  if (!s || s.games <= 0) return { kind: "unpicked", total: stats.games };
  const [lo, hi] = wilson(s.wins, s.games);
  return { kind: "picked", pickRate: s.games / stats.games, wr: shrink(s.wins, s.games, 0.5, 50), raw: s.wins / s.games, lo, hi, games: s.games, low: sampleBadge(s.games) === "low" };
}

/**
 * Screen reader text for one rune (the visible tooltip is `RuneTooltip`): pick rate, the Bayesian-shrunk win rate with the raw rate and
 * the 95% Wilson range, the games, and a low-data note under 50 games. Null without `runeStats` (old backend) or when no game has a rune page.
 */
export function runeTip(stats: RuneStats | undefined, row: RuneRow, id: number): string | null {
  const d = runeTipData(stats, row, id);
  if (!d) return null;
  if (d.kind === "unpicked") return `Not picked in any of the ${d.total.toLocaleString()} games with a full rune page`;
  const parts = [`Pick rate ${pc(d.pickRate)}`, `Win rate ${pc(d.wr)} (raw ${pc(d.raw)}, 95% range ${pc(d.lo, 0)}–${pc(d.hi, 0)})`, `${d.games.toLocaleString()} games`];
  if (d.low) parts.push("Low data: few games, treat with caution");
  return parts.join(" · ");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/**
 * Data Dragon rune text is markup ("<br>", keyword and colour tags, "&nbsp;"). Returns it as plain paragraphs: line breaks and list items start a new
 * paragraph, every other tag is dropped, entities are decoded. The result is rendered as text, never as HTML.
 */
export function runeParagraphs(markup: string | undefined): string[] {
  if (!markup) return [];
  return markup
    .replace(/<\s*li\b[^>]*>/gi, "\n• ")
    .replace(/<\s*(?:br|hr|\/p|\/li|\/ul)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#\d+|[a-z]+);/gi, (m, e: string) => e[0] === "#" ? String.fromCodePoint(Number(e.slice(1))) : (ENTITIES[e.toLowerCase()] ?? m))
    .split(/\n+/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
}
