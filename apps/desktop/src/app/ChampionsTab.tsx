import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { QUEUE_FILTERS, type QueueFilter } from "@apex/schema";
import { ChampIconLink, ChampLink } from "../components/ChampLink";
import { QueueFilterChips } from "../components/MatchRow";
import { LowBadge, LowChip, WinRateCell, rate } from "../components/StatRows";
import { Skeleton } from "../components/ui";
import { useChampionStats } from "../lib/api";
import { useChampName } from "../lib/ddragon";
import { championHighlights, goldDiffCell, goldDiffTitle, hasGoldDiff, nextChampionSort, sortChampions, syncLine, type ChampionRow, type ChampionSortKey } from "../lib/championTable";
import type { SortDir } from "../lib/relationSort";

const COLUMNS: { key: ChampionSortKey; label: string; title?: string }[] = [
  { key: "champion", label: "Champion" }, { key: "games", label: "Games" },
  { key: "winRate", label: "Win rate", title: "Adjusted toward 50% for small samples; hover a value for the raw rate and range." },
  { key: "kda", label: "KDA" }, { key: "kp", label: "KP", title: "Kill participation" },
  { key: "damage", label: "DMG/m", title: "Damage to champions per minute" }, { key: "cs", label: "CS/m" },
  { key: "gold15", label: "Gold @15", title: "Average gold lead over the lane opponent at 15 min, only from games with a stored timeline (the number in brackets). A correlation with winning, not a cause." },
  { key: "form", label: "Last 5", title: "Newest first" },
];

/** Last results as W / L letters, so colour is never the only cue. */
function Form({ last }: { last: boolean[] }) {
  return (<span className="inline-flex gap-0.5" role="img" aria-label={`Last ${last.length}, newest first: ${last.map((w) => (w ? "win" : "loss")).join(", ")}`}>
    {last.map((w, i) => <span key={i} aria-hidden className={`w-5 h-5 grid place-items-center rounded text-[0.625rem] font-semibold ${w ? "bg-good/15 text-good" : "bg-bad/15 text-bad"}`}>{w ? "W" : "L"}</span>)}
  </span>);
}

function Highlight({ label, row, value }: { label: string; row: ChampionRow | null; value: (r: ChampionRow) => string }) {
  return (<div className="glass rounded-lg p-4 flex items-center gap-3 min-w-0" role="group" aria-label={label}>
    {row ? <ChampIconLink id={row.champion} name={row.name} size={44} /> : null}
    <div className="min-w-0 leading-tight">
      <div className="text-xs text-muted">{label}</div>
      <div className="text-sm font-medium truncate">{row ? <ChampLink id={row.champion} name={row.name} /> : "Not enough games"}</div>
      {row && <div className="text-xs text-muted tabular-nums">{value(row)}<LowBadge games={row.games} compact /></div>}
    </div>
  </div>);
}

/** Profile "Champions" tab: one row per champion over the whole ranked season (P.4d3), from the backend's stored games; a progress line shows while older games are still loading. */
export function ChampionsTab({ id, queue, onQueue }: { id: string; queue: QueueFilter; onQueue: (q: QueueFilter) => void }) {
  const [sort, setSort] = useState<{ key: ChampionSortKey; dir: SortDir }>({ key: "games", dir: "desc" });
  const q = useChampionStats(id, queue), champName = useChampName();
  const rows: ChampionRow[] = (q.data?.champions ?? []).map((c) => ({ ...c, name: champName(c.champion) }));
  const gold = hasGoldDiff(rows), columns = gold ? COLUMNS : COLUMNS.filter((c) => c.key !== "gold15");   // an older backend sends no gold diff: no column
  const h = championHighlights(rows), queueLabel = QUEUE_FILTERS.find((f) => f.key === queue)?.label ?? "";
  return (<div className="mt-4 space-y-3">
    <QueueFilterChips value={queue} onChange={onQueue} />
    <div className="flex items-center gap-3 text-xs text-muted" aria-live="polite">
      <span className="font-medium text-text">Season {q.data?.season ?? ""}</span>
      {q.data && <span className="tabular-nums">{q.data.games} {queueLabel} games</span>}
      {syncLine(q.data?.sync) && <span>{syncLine(q.data?.sync)}</span>}
    </div>
    {q.isLoading && <Skeleton className="h-64" />}
    {q.isError && <div role="alert" className="glass rounded-lg p-4 text-sm text-bad">{(q.error as Error).message}</div>}
    {q.data && <div aria-busy={q.isPlaceholderData} className={`space-y-3 transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""}`}>
      {rows.length === 0 ? <div className="glass rounded-lg p-4 text-sm text-muted">{q.data.sync?.running ? "Loading your season games…" : `No ${queueLabel} games this season.`}</div> : <>
        <div className="grid grid-cols-3 gap-3">
          <Highlight label="Best win rate" row={h.best} value={(r) => `${Math.round((r.wins / r.games) * 100)}% in ${r.games} games`} />
          <Highlight label="Most played" row={h.played} value={(r) => `${r.games} games`} />
          <Highlight label="In form" row={h.form} value={(r) => `${r.last.filter(Boolean).length} wins in last ${r.last.length}`} />
        </div>
        <div className="glass rounded-lg p-3 overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <caption className="sr-only">Champion statistics</caption>
            <thead className="text-xs text-muted"><tr>
              {columns.map((c, i) => {
                const on = sort.key === c.key, Icon = !on ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
                return (<th key={c.key} scope="col" aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={`font-normal pl-3 ${i === 0 ? "text-left" : "text-right"}`}>
                  <button type="button" title={c.title} onClick={() => setSort((s) => nextChampionSort(s, c.key))} className={`focus-ring rounded inline-flex items-center gap-1 whitespace-nowrap ${on ? "text-text" : ""}`}>{c.label}<Icon size={12} aria-hidden /></button>
                </th>);
              })}
            </tr></thead>
            <tbody>
              {sortChampions(rows, sort.key, sort.dir).map((c) => {
                const w = rate(c.wins, c.games);
                return (<tr key={c.champion} className="border-t border-line/10">
                  <th scope="row" className="py-2 pl-3 text-left font-medium">
                    <span className="flex items-center gap-2"><ChampIconLink id={c.champion} name={c.name} size={32} /><ChampLink id={c.champion} name={c.name} /></span>
                  </th>
                  <td className="pl-3 text-right whitespace-nowrap">{c.games}<LowBadge games={c.games} compact /></td>
                  <td className="pl-3 text-right"><WinRateCell value={w.adj} raw={w.raw} lo={w.lo} hi={w.hi} note={`${c.wins}W ${c.games - c.wins}L`} /></td>
                  <td className="pl-3 text-right" title={`${(c.kills / c.games).toFixed(1)} / ${(c.deaths / c.games).toFixed(1)} / ${(c.assists / c.games).toFixed(1)} per game`}>{c.deaths ? ((c.kills + c.assists) / c.deaths).toFixed(2) : "Perfect"}</td>
                  <td className="pl-3 text-right">{c.kp === null ? "—" : `${Math.round(c.kp * 100)}%`}</td>
                  <td className="pl-3 text-right">{Math.round(c.damagePerMin)}</td>
                  <td className="pl-3 text-right">{c.csPerMin.toFixed(1)}</td>
                  {gold && <td className="pl-3 text-right whitespace-nowrap" title={goldDiffTitle(c)}>{(() => {
                    const g = goldDiffCell(c);
                    return g ? <><span className={`font-medium ${g.low ? "opacity-70" : ""} ${({ good: "text-good", bad: "text-bad", neutral: "text-muted" })[g.band]}`}>{g.text}</span><span className="ml-1 text-xs text-muted">({g.games})</span>{g.low && <span className="ml-1"><LowChip compact /></span>}<span className="sr-only">{goldDiffTitle(c)}</span></> : <span className="text-muted" aria-label={goldDiffTitle(c)}>—</span>;
                  })()}</td>}
                  <td className="pl-3 text-right"><Form last={c.last} /></td>
                </tr>);
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted">Whole ranked season, remakes left out.{gold && " Gold @15 counts only games with a stored timeline."}</p>
      </>}
    </div>}
  </div>);
}
