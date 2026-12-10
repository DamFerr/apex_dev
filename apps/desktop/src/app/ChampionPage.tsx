import { Fragment, useState, type ReactNode } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { ChampIcon } from "../components/ChampIcon";
import { FilterBar } from "../components/FilterBar";
import { Chip, Skeleton } from "../components/ui";
import { RoleIcon } from "../components/RoleIcon";
import { BuildBlock } from "./BuildBlock";
import { StatStrip } from "./StatStrip";
import { RelationsPanel } from "./RelationsPanel";
import { HistoryPanel } from "./HistoryPanel";
import { useChampion, useChampions, useScope } from "../lib/api";
import type { ChampionDetail, Role } from "@apex/schema";
import { splashUrl } from "../lib/ddragon";

/** Dims a section while it still shows the previous role's or filter's numbers (its own request has no answer yet). */
function Fresh({ id, kinds, children }: { id: string; kinds: string[]; children: ReactNode }) {
  const scope = useScope();
  const waiting = useIsFetching({ predicate: ({ queryKey: k, state }) => k[0] === scope && kinds.includes(k[1] as string) && k[2] === id && state.data === undefined }) > 0;
  return <div aria-busy={waiting} className={`transition-opacity duration-200 ${waiting ? "opacity-60" : ""}`}>{children}</div>;
}

export function ChampionPage() {
  const { id = "" } = useParams(), { data: detail, isError, error } = useChampion(id), [picked, setPicked] = useState<Role>();
  // The champions list, when it is already loaded, holds the same summary: the page and its panels start from it instead of waiting for the detail.
  const list = useChampions().data, row = list?.champions.find((x) => x.id === id);
  const c: ChampionDetail | undefined = detail ?? (list && row && { ...row, totalGames: list.totalGames, builds: [], runes: [], matchups: [] });
  // The one role switch of the page: build, history, counters and synergy all follow it. A role this champion does not play falls back to its main one.
  const role = c ? (picked && c.roles.includes(picked) ? picked : c.roles[0]) : undefined;
  if (isError) return (
    <div className="space-y-4"><Link to="/champions" className="focus-ring inline-flex items-center gap-1 text-sm text-muted hover:text-text rounded-md"><ArrowLeft size={14} /> Champions</Link>
      <FilterBar /><div className="glass rounded-lg p-8 text-sm text-bad">{(error as Error).message}. Try different filters, or <Link className="underline" to="/champions">go back to champions</Link>.</div></div>);
  if (!c) return <div className="space-y-3"><Skeleton className="h-40" /><Skeleton className="h-24" /><Skeleton className="h-64" /></div>;
  return (<div className="champion-page space-y-7">
    <Link to="/champions" className="focus-ring inline-flex items-center gap-1 text-sm text-muted hover:text-text rounded-md"><ArrowLeft size={14} /> Champions</Link>
    <FilterBar />
    <div className="relative h-40 rounded-xl overflow-hidden border border-line/10 bg-gradient-to-br from-accent/30 to-surface">
      <div className="absolute inset-0 bg-cover bg-[center_20%] opacity-50" style={{ backgroundImage: `url(${splashUrl(c.id)})` }} />
      <div className="absolute inset-0 bg-gradient-to-t from-base via-base/40 to-transparent" />
      {/* Deeper vignette behind the name and role tags so they stay readable over any splash art. */}
      <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse 70% 120% at 0% 100%, rgb(var(--base) / .92), rgb(var(--base) / .55) 45%, transparent 75%)" }} />
      <div className="absolute bottom-4 left-5 flex items-center gap-4">
        <span className="block shrink-0 rounded-lg overflow-hidden leading-none ring-1 ring-line/40 shadow-panel"><ChampIcon id={c.id} name={c.name} size={64} /></span>
        <div><h1 className="font-display text-3xl font-semibold">{c.name}</h1>
          <div className="text-xs text-muted flex items-center gap-2">{c.roles.map((r) => <span key={r} className="inline-flex items-center gap-1"><RoleIcon role={r} size={14} decorative />{r}</span>)}<span>· {c.tags.join(", ")}</span></div></div>
      </div>
      {c.roles.length > 1 && <div className="absolute bottom-4 right-5 flex flex-wrap items-center justify-end gap-2" role="group" aria-label="Role">
        {c.roles.map((r) => <Chip key={r} active={role === r} onClick={() => setPicked(r)}><span className="inline-flex items-center gap-1.5"><RoleIcon role={r} size={16} decorative />{r}</span></Chip>)}</div>}
    </div>
    {/* Keyed by champion: tabs, sorting and the chosen build type start over on another champion. */}
    <Fragment key={c.id}>
      <Fresh id={c.id} kinds={["champion", "patches"]}><StatStrip c={c} role={role} /></Fresh>
      <Fresh id={c.id} kinds={["build"]}><BuildBlock id={c.id} role={role} /></Fresh>
      <Fresh id={c.id} kinds={["patches", "lengths"]}><HistoryPanel id={c.id} role={role} /></Fresh>
      <Fresh id={c.id} kinds={["relations"]}><RelationsPanel id={c.id} role={role} /></Fresh>
    </Fragment>
  </div>);
}
