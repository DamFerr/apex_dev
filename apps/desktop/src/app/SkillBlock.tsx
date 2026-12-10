import { Fragment } from "react";
import { ChevronRight } from "lucide-react";
import type { BuildBlockType } from "@apex/schema";
import { LowBadge, pct, rate, wrClass } from "../components/StatRows";
import { GameIcon } from "../components/GameIcon";

type Core = BuildBlockType;
const wr = (wins: number, games: number) => { const s = rate(wins, games); return <span className={`tabular-nums font-medium ${wrClass(s.adj)}`} title={`Raw ${pct(s.raw)} · 95% ${pct(s.lo, 0)}–${pct(s.hi, 0)}`}>{pct(s.adj)}</span>; };
/** Q/W/E/R badge colors (semantic, L.4): blue, teal, purple, amber. */
const KEY_TONE = { Q: "bg-sky-400/25 text-sky-300", W: "bg-teal-400/25 text-teal-300", E: "bg-purple-400/25 text-purple-300", R: "bg-amber-400/25 text-amber-300" } as const;
const Arrow = () => <ChevronRight size={14} className="text-muted/70 shrink-0" aria-hidden />;

function Stat({ label, wins, games, hint, heading = false }: { label: string; wins: number; games: number; hint?: string; heading?: boolean }) {
  return (<div className="flex items-baseline justify-between gap-3">
    <span className={heading ? "text-[1rem] leading-6 font-semibold font-display" : "text-sm text-muted"} title={hint}>{label}</span>
    <span className="inline-flex items-baseline gap-2"><span className="text-xl font-semibold font-display leading-none">{wr(wins, games)}</span><span className="text-xs text-muted">{games.toLocaleString()} games</span><LowBadge games={games} /></span></div>);
}


/** Max order as icons plus the 18-level grid (one lit cell per level). */
export function SkillBlock({ id, b }: { id: string; b: Pick<Core, "skillOrder"> }) {
  const s = b.skillOrder; if (!s) return null;
  const grid = s.grid ?? s.levels, levels = Array.from({ length: grid.length }, (_, i) => i + 1);
  const cols = { gridTemplateColumns: `30px repeat(${grid.length}, minmax(0, 1fr))` };   // fluid: cells grow and shrink with the width, never scroll
  return (<div className="space-y-3 w-full">
    <Stat label="Skill order" wins={s.wins} games={s.games} heading hint="Most common max order among games with a match timeline" />
    <div className="flex items-center gap-3"><span className="text-sm text-muted">Max order</span>
      <div className="flex items-center gap-1" aria-label={`Max order ${s.max.join(" then ")}`}>{s.max.map((k, i) => <Fragment key={k}>{i > 0 && <Arrow />}<GameIcon kind="ability" champion={id} slot={k as "Q" | "W" | "E"} size={34} /></Fragment>)}</div>
    </div>
    <div role="table" aria-label="Skill order by level" className="space-y-1 text-xs w-full">
      <div role="row" className="grid items-center gap-0.5 text-muted text-center rounded-full bg-raised/60 py-1" style={cols}><span aria-hidden />{levels.map((l) => <span key={l} role="columnheader" className="tabular-nums">{l}</span>)}</div>
      {(["Q", "W", "E", "R"] as const).map((k) => <div key={k} role="row" className="grid items-center gap-0.5" style={cols}>
        <GameIcon kind="ability" champion={id} slot={k} size={24} keyBadge={false} />
        {grid.map((g, i) => <span key={i} role="cell" data-on={g === k} aria-label={g === k ? `Level ${i + 1}: ${k}` : undefined}
          className={`h-7 grid place-items-center rounded-sm font-semibold ${g === k ? KEY_TONE[k] : "bg-raised/40"}`}>{g === k ? k : ""}</span>)}</div>)}
    </div>
    <span className="sr-only">First 9 levels: {s.levels.join(" ")}</span>
    <div className="text-[11px] text-muted" title="Levels 1–9: the most common real sequence among games with this max order. Later levels follow the max order (R at 6, 11 and 16).">Levels 1–9 real · later levels follow the max order</div>
  </div>);
}
