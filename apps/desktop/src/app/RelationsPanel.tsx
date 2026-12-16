import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { relationStat } from "@apex/stats-core";
import type { RelationLine, Role } from "@apex/schema";
import { ChampLink, ChampIconLink } from "../components/ChampLink";
import { RoleIcon } from "../components/RoleIcon";
import { Tabs } from "../components/Tabs";
import { LowBadge, pct, WinRateCell } from "../components/StatRows";
import { Chip, Skeleton, spring } from "../components/ui";
import { useChampionRelations } from "../lib/api";
import { fmtLead, isLowLane, LANE_METRICS, LANE_MINUTES, laneAt, laneSummary, leadBand } from "../lib/laneDiff";
import { isLowGames, nextSort, sortRelations, type RelationSortKey, type SortDir } from "../lib/relationSort";

type Kind = "matchups" | "synergy";
type SortState = { key: RelationSortKey; dir: SortDir };
/** Counters start with the champions that beat this one (lowest vs expected first), synergy with the best partners. */
const startSort = (k: Kind): SortState => ({ key: "delta", dir: k === "matchups" ? "asc" : "desc" });
const ROLE_ORDER: Role[] = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];
type Mate = Role | "ALL";
const COLLAPSED = 12;
/** "+2.1 pp" / "−1.4 pp" (a real minus sign), so the sign never gets lost. */
const signed = (d: number) => { const a = Math.abs(d).toFixed(1); return `${Number(a) === 0 ? "" : d < 0 ? "\u2212" : "+"}${a} pp`; };
/** The bar is full at 10 points either way: more than that is outside what a sample this size can usually support. */
const BAR_FULL_PP = 10;

/** A table header you can click to sort by that column; `aria-sort` and the arrow show the current order. */
function SortTh({ k, label, sort, onSort, left, colSpan, title, className = "" }: { k: RelationSortKey; label: string; sort: SortState; onSort: (k: RelationSortKey) => void; left?: boolean; colSpan?: number; title?: string; className?: string }) {
  const on = sort.key === k, Icon = !on ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return <th scope="col" colSpan={colSpan} aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={`font-normal ${left ? "text-left" : "text-right"} ${className}`}>
    <button type="button" onClick={() => onSort(k)} title={title} className={`focus-ring inline-flex items-center gap-1 rounded whitespace-nowrap transition-colors hover:text-text ${on ? "text-text" : ""}`}>{label}<Icon size={12} aria-hidden className={on ? "" : "opacity-40"} /></button></th>;
}

/**
 * Lane counters and teammate synergies of one champion in the role chosen once at the top of the champion page. Every row shows its sample size, a win rate shrunk toward what the
 * two champions' overall win rates predict (so a tiny sample sits near "expected"), and the difference in percentage points.
 */
export function RelationsPanel({ id, role }: { id: string; role?: Role }) {
  const [kind, setKind] = useState<Kind>("matchups"), [sort, setSort] = useState<SortState>(startSort("matchups")), [mate, setMate] = useState<Mate>("ALL"), [all, setAll] = useState(false), [minute, setMinute] = useState<number>(15), [hideLow, setHideLow] = useState(false);
  const { data, isLoading, isError } = useChampionRelations(id, role);
  const { rows, hidden } = useMemo(() => {
    if (!data) return { rows: [], hidden: 0 };
    const k = kind === "matchups" ? "matchup" : "synergy", lines: RelationLine[] = kind === "matchups" ? data.matchups : data.synergies;
    // Counters are only the champions that really play the lane in this role; synergy can be narrowed to one teammate role.
    const kept = lines.filter((l) => (kind === "matchups" ? l.role === data.role : mate === "ALL" || l.role === mate)), pool = hideLow ? kept.filter((l) => !isLowGames(l.games)) : kept;
    const out = pool.map((l) => { const s = relationStat(k, data.base, { games: l.baseGames, wins: l.baseWins }, { games: l.games, wins: l.wins }); return { l, s, name: l.name, games: l.games, winRate: s.observed, delta: s.delta, lane: l.lane }; });
    return { rows: sortRelations(out, sort.key, sort.dir, minute), hidden: kept.length - pool.length };
  }, [data, kind, sort, mate, minute, hideLow]);
  const onSort = (k: RelationSortKey) => { setSort((cur) => nextSort(cur, k)); setAll(false); };
  const mates = ROLE_ORDER.filter((r) => r !== data?.role);
  const shown = all ? rows : rows.slice(0, COLLAPSED);
  // Lane columns only exist for matchups, and only once at least one opponent has games with a stored timeline.
  const hasLane = kind === "matchups" && !!data?.matchups.some((l) => l.lane?.length);

  return (<section className="glass rounded-lg p-5 space-y-4" aria-label="Matchups and synergy">
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="font-display text-lg font-semibold mr-auto">Matchups and synergy</h2>
    </div>
    <Tabs id="relations" value={kind} onChange={(k) => { setKind(k); setSort(startSort(k)); setAll(false); }} tabs={[{ key: "matchups", label: "Counters" }, { key: "synergy", label: "Synergy" }]} />
    <div className="flex items-center gap-2 text-xs text-muted">
      <span className="mr-auto truncate">{kind === "matchups" ? `Lane opponents in ${data?.role ?? "this role"}` : "Teammates"}</span>
      <Chip active={hideLow} onClick={() => { setHideLow((v) => !v); setAll(false); }}><span title="Hide champions with fewer than 50 games (LOW DATA)">Hide low data</span></Chip>
    </div>
    {kind === "synergy" && <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
      <span className="mr-auto">Teammate role</span>
      <Chip active={mate === "ALL"} onClick={() => { setMate("ALL"); setAll(false); }}>All</Chip>
      {mates.map((r) => <Chip key={r} active={mate === r} onClick={() => { setMate(r); setAll(false); }}><span className="inline-flex items-center gap-1.5"><RoleIcon role={r} size={16} decorative />{r}</span></Chip>)}
    </div>}
    {hasLane && <div className="flex items-center gap-2 text-xs text-muted">
      <span className="mr-auto" title="Average lead over the lane opponent at the chosen minute, from the few collected games that kept a timeline. A correlation with winning, not a cause.">Lane lead at<span className="sr-only">: average lead over the lane opponent at the chosen minute, from the few collected games that kept a timeline. A correlation with winning, not a cause.</span></span>
      {LANE_MINUTES.map((m) => <Chip key={m} active={minute === m} onClick={() => setMinute(m)}>{m} min</Chip>)}
    </div>}
    <div role="tabpanel" aria-label={kind === "matchups" ? "Matchups" : "Synergy"}>
      {isLoading && <Skeleton className="h-48" />}
      {isError && <div className="text-sm text-muted" title="Matchups could not be loaded from the local backend.">Matchups unavailable<span className="sr-only">: could not be loaded from the local backend.</span></div>}
      {data && rows.length === 0 && hidden > 0 && <div className="text-sm text-muted" title="Every champion here has fewer than 50 games. Turn off Hide low data to see them.">Only low data champions<span className="sr-only">: every champion here has fewer than 50 games. Turn off Hide low data to see them.</span></div>}
      {data && rows.length === 0 && hidden === 0 && (() => { const tip = `A pairing needs 5+ games${data.base.games === 0 ? ` (none as ${data.role ?? "this role"})` : ""}.`; return <div className="text-sm text-muted" title={tip}>Not enough games yet<span className="sr-only">: {tip}</span></div>; })()}
      {rows.length > 0 && <table className="w-full text-sm tabular-nums">
        <caption className="sr-only">{kind === "matchups" ? "Lane counters" : "Teammate synergy"} sorted by {({ champion: "champion name", games: "games played", winRate: "win rate", delta: "difference from expected", gold: `gold lead at ${minute} minutes`, cs: `CS lead at ${minute} minutes`, xp: `XP lead at ${minute} minutes` })[sort.key]}, {sort.dir === "asc" ? "ascending" : "descending"}</caption>
        <thead className="text-xs text-muted"><tr>
          <SortTh k="champion" label="Champion" sort={sort} onSort={onSort} left />
          <SortTh k="games" label="Games" sort={sort} onSort={onSort} />
          <SortTh k="winRate" label="Win rate" sort={sort} onSort={onSort} title="Adjusted toward the expected rate, so small samples are not overstated. Hover a value for the raw rate, the expected rate and the 95% range." />
          <SortTh k="delta" label="vs expected" sort={sort} onSort={onSort} colSpan={2} className="pl-2" />
          {hasLane && LANE_METRICS.map((m) => <SortTh key={m.key} k={m.key} label={m.label} sort={sort} onSort={onSort} className="pl-3" title={`${m.label} lead at ${minute} minutes`} />)}</tr></thead>
        <motion.tbody key={`${role}-${kind}-${sort.key}-${sort.dir}-${mate}-${all}-${hideLow}`} initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.02 } } }}>
          {shown.map(({ l, s }) => { const w = Math.min(100, (Math.abs(s.delta) / BAR_FULL_PP) * 100), good = s.delta >= 0.5, bad = s.delta <= -0.5; return (
            <motion.tr key={`${l.champion}-${l.role}`} variants={{ h: { opacity: 0, y: 6 }, s: { opacity: 1, y: 0 } }} transition={spring} className="h-9 border-t border-line/5 even:bg-line/[0.02] hover:bg-line/[0.05] transition-colors">
              <td className="whitespace-nowrap"><span className="inline-flex items-center gap-2 align-middle"><ChampIconLink id={l.champion} name={l.name} size={26} /><ChampLink id={l.champion} name={l.name} />
                {kind === "synergy" && mate === "ALL" && <span className="inline-flex items-center gap-1 text-xs text-muted"><RoleIcon role={l.role} size={14} decorative />{l.role}</span>}</span><LowBadge games={l.games} /></td>
              <td className="text-right tabular-nums text-muted">{l.games.toLocaleString()}</td>
              <td className="text-right"><WinRateCell value={s.observed} raw={s.raw} lo={s.lo} hi={s.hi} note={`expected ${pct(s.expected)}`} /></td>
              <td className={`text-right tabular-nums font-medium pl-2 whitespace-nowrap ${good ? "text-good" : bad ? "text-bad" : "text-muted"}`}>{signed(s.delta)}</td>
              <td className="w-20 pl-2" aria-hidden><div className="relative h-1.5 rounded-full bg-line/10">
                <span className="absolute inset-y-0 left-1/2 w-px bg-line/30" />
                <motion.span className={`absolute inset-y-0 rounded-full ${s.delta >= 0 ? "left-1/2 bg-good/70" : "right-1/2 bg-bad/70"}`} initial={{ width: 0 }} animate={{ width: `${w / 2}%` }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} /></div></td>
              {hasLane && LANE_METRICS.map(({ key: metric }) => { const d = laneAt(l.lane, minute), tip = d ? laneSummary(l.name, d) : `${l.name} at ${minute} min: no collected game with a timeline reached this minute.`;
                return <td key={metric} className="text-right pl-3 whitespace-nowrap" title={tip}>{d
                  ? <span className={`tabular-nums font-medium ${isLowLane(d) ? "opacity-70" : ""} ${({ good: "text-good", bad: "text-bad", neutral: "text-muted" })[leadBand(metric, d[metric])]}`}>{fmtLead(metric, d[metric])}</span>
                  : <span className="text-muted" aria-hidden>{"\u2013"}</span>}<span className="sr-only">{tip}</span></td>; })}
            </motion.tr>); })}
        </motion.tbody>
      </table>}
      {rows.length > 0 && <p className="pt-3 text-xs text-muted" title="Compares the win rate with what the two champions' overall win rates predict, in percentage points. Win rates are adjusted toward that expected value, so a small sample stays close to it.">vs expected: pp difference from what overall win rates predict</p>}
      {rows.length > COLLAPSED && <div className="pt-3"><Chip onClick={() => setAll((a) => !a)}>{all ? "Show fewer" : `Show all ${rows.length}`}</Chip></div>}
    </div>
  </section>);
}
