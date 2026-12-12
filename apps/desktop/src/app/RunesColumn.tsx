import { useState, type ReactNode } from "react";
import type { BuildBlockType, RunePageStat, RuneStats } from "@apex/schema";
import { customFromPage, customMissing, customPerkIds, pickPrimary, pickSecondary, pickShard, setPrimaryStyle, setSecondaryStyle, SHARD_NAMES, SHARD_ROWS, type CustomRunes } from "@apex/lcu-core";
import { pct, rate, wrClass } from "../components/StatRows";
import { useRuneLookup, useRunes } from "../lib/ddragon";
import { GameIcon } from "../components/GameIcon";
import { runeTip, runeTipData, type RuneRow } from "./runeTip";
import { RuneTooltip, type RuneCard } from "./RuneTooltip";

type Core = BuildBlockType;
const wr = (wins: number, games: number) => { const s = rate(wins, games); return <span className={`tabular-nums font-medium ${wrClass(s.adj)}`} title={`Raw ${pct(s.raw)} · 95% ${pct(s.lo, 0)}–${pct(s.hi, 0)}`}>{pct(s.adj)}</span>; };
const Heading = ({ children }: { children: ReactNode }) => <div className="text-[1rem] leading-6 font-semibold font-display">{children}</div>;

/** One rune (or shard) among the others of its row: the chosen one is lit, the rest are dimmed, like in the game's rune editor. */
function Pick({ on, children, onClick, label, keystone = false, tip, card }: { on: boolean; children: ReactNode; onClick?: () => void; label?: string; keystone?: boolean; tip?: string | null; card?: RuneCard | null }) {
  // inline-flex + shrink-0: the ring hugs the icon exactly (a plain span as a flex item got line-height space below the icon and the ring turned into a tall oval)
  // With a tip, the icon box inside (`GameIcon` sets its own `title` = the name, and the innermost title wins) ignores the mouse, so THIS tooltip shows; clicks still reach the button.
  const cls = `inline-flex shrink-0 rounded-full transition-[opacity,filter] ${tip || card ? "[&>span]:pointer-events-none " : ""}${on ? (keystone ? "ring-2 ring-gold shadow-[0_0_18px_-2px_rgb(var(--gold)/.7)]" : "ring-2 ring-gold/60 shadow-[0_0_10px_-3px_rgb(var(--gold)/.5)]") : onClick ? "opacity-[.35] grayscale hover:opacity-100 hover:grayscale-0" : "opacity-25 grayscale"}`;
  // With `onClick` (setup page, K.6b) the rune is a button: click it to put it in your own rune page.
  // `tip` (O.3b): pick rate and win rate of this rune in the tooltip, and as text for screen readers (button: in the label; plain icon: a hidden sibling).
  // `card` (the rich tooltip, RuneTooltip) replaces the native title; the screen reader text stays.
  const title = card ? undefined : tip ? (label ? `${label}\n${tip}` : tip) : label;
  const el = onClick ? <button type="button" onClick={onClick} aria-pressed={on} aria-label={tip ? `${label ?? "Rune"}. ${tip}` : label} title={title} data-selected={on} className={`focus-ring ${cls}`}>{children}</button> : <span data-selected={on} title={title} className={cls}>{children}{tip && <span className="sr-only">{label ? `${label}. ` : ""}{tip}</span>}</span>;
  return card ? <RuneTooltip card={card}>{el}</RuneTooltip> : el;
}

/** The tooltip card of one rune or shard: its description (runes only) and numbers. Null when there is neither, so the plain name tooltip stays. */
const cardOf = (id: number, kind: "rune" | "shard", name: string | undefined, desc: string | undefined, stats: RuneStats | undefined, row: RuneRow): RuneCard | null => {
  const data = runeTipData(stats, row, id);
  return desc || data ? { id, kind, name: name ?? `${kind === "rune" ? "Rune" : "Shard"} ${id}`, desc, data } : null;
};

/** A rune tree with every rune of it, the chosen ones lit. Falls back to just the chosen runes when Data Dragon is unavailable. */
function RuneTree({ styleId, chosen, primary, label, compact = false, wide = false, onStyle, onRune, lockedStyleId, stats }: { styleId: number; chosen: number[]; primary: boolean; label: string; compact?: boolean; wide?: boolean; onStyle?: (id: number) => void; onRune?: (id: number, row: number) => void; lockedStyleId?: number; stats?: RuneStats }) {
  const styles = useRunes().data, names = useRuneLookup(), st = styles?.find((s) => s.id === styleId), on = new Set(chosen);
  const rows = st ? (primary ? st.slots : st.slots.slice(1)).map((sl) => sl.runes.map((r) => r.id)) : [chosen];
  return (<div role="group" aria-label={label} className={wide ? "space-y-3" : compact ? "space-y-2" : "space-y-4"}>
    <div className={`flex items-center gap-2 text-xs text-muted ${wide ? "justify-start" : "justify-center"}`}>
      {(styles ?? []).map((s) => onStyle
        ? <button key={s.id} type="button" onClick={() => onStyle(s.id)} disabled={s.id === lockedStyleId} aria-pressed={s.id === styleId} aria-label={`${s.name} tree`} title={s.name} className={`focus-ring rounded-full ${s.id === styleId ? "" : "opacity-30 grayscale hover:opacity-100 hover:grayscale-0 disabled:opacity-10 disabled:hover:grayscale disabled:hover:opacity-10"}`}><GameIcon kind="rune" id={s.id} size={22} /></button>
        : <span key={s.id} className={s.id === styleId ? "" : "opacity-30 grayscale"}><GameIcon kind="rune" id={s.id} size={22} /></span>)}
      {!styles && <GameIcon kind="rune" id={styleId} size={22} />}<span className="text-text text-sm font-medium">{names.get(styleId)?.name}</span></div>
    {rows.map((ids, ri) => <div key={ri} className={`flex items-center ${wide ? "justify-around h-12" : `justify-center ${compact ? "gap-3 h-10" : "gap-4 h-14"}`}`}>{ids.map((id) => <Pick key={id} on={on.has(id)} keystone={primary && ri === 0} onClick={onRune && (() => onRune(id, ri))} label={names.get(id)?.name} tip={runeTip(stats, primary ? "primary" : "secondary", id)} card={cardOf(id, "rune", names.get(id)?.name, names.get(id)?.desc, stats, primary ? "primary" : "secondary")}><GameIcon kind="rune" id={id} size={primary && ri === 0 ? (wide ? 44 : compact ? 40 : 54) : wide ? 36 : compact ? 30 : 42} /></Pick>)}</div>)}
  </div>);
}

function Shards({ ids, compact = false, wide = false, onShard, stats }: { ids: (number | null)[]; compact?: boolean; wide?: boolean; onShard?: (row: number, id: number) => void; stats?: RuneStats }) {
  return (<div role="group" aria-label="Stat shards" className={wide ? "space-y-3" : compact ? "space-y-1.5" : "space-y-3"}>
    {wide && <div className="flex items-center h-[22px] text-sm font-medium">Stat shards</div>}
    {[0, 1, 2].map((row) => { const opts = ids[row] == null || SHARD_ROWS[row].includes(ids[row]!) ? SHARD_ROWS[row] : [...SHARD_ROWS[row], ids[row]!];
      return <div key={row} className={`flex items-center ${wide ? "justify-around h-12" : "justify-center gap-4"}`}>{opts.map((id) => <Pick key={id} on={id === ids[row]} onClick={onShard && (() => onShard(row, id))} label={SHARD_NAMES[id]} tip={runeTip(stats, row as RuneRow, id)} card={cardOf(id, "shard", SHARD_NAMES[id], undefined, stats, row as RuneRow)}><GameIcon kind="shard" id={id} size={wide ? 30 : compact ? 22 : 32} /></Pick>)}</div>; })}
  </div>);
}

/** The three rune parts. `wide`: primary, secondary and shards side by side, each a third of the panel. Otherwise primary left, secondary over shards right. */
function RuneGrid({ wide, compact, a, b, c }: { wide: boolean; compact: boolean; a: ReactNode; b: ReactNode; c: ReactNode }) {
  if (wide) return <div className="grid grid-cols-3 gap-3 items-start">{[a, b, c].map((n, i) => <div key={i} className="min-w-0 rounded-lg bg-raised/30 border border-line/5 p-3">{n}</div>)}</div>;
  return (<div className={`grid grid-cols-2 ${compact ? "gap-x-4" : "gap-x-8 gap-y-6 rounded-lg bg-raised/30 border border-line/5 p-6"}`}>{a}<div className={compact ? "space-y-3" : "space-y-6"}>{b}{c}</div></div>);
}

/** `choose`: on the draft setup page the pages are the import's choice (index = the page that is written, null = none chosen and too few games, so Apex defaults are written). */
/** `custom` / `onCustom` (K.6b): the rune page you make by hand. When given, the runes on the page are clickable; `onCustom(null)` goes back to the collected pages. */
interface Choose { index: number | null; onPick: (i: number) => void; custom?: CustomRunes; onCustom?: (c: CustomRunes | null) => void }
export function RunesColumn({ b, choose, compact = false, wide = false }: { b: Pick<Core, "runePages" | "keystones" | "runeStats">; choose?: Choose; compact?: boolean; wide?: boolean }) {
  const [shown, setShown] = useState(0), names = useRuneLookup(), at = choose ? (choose.index ?? 0) : shown, styles = useRunes().data;
  const page: RunePageStat | undefined = b.runePages[Math.min(at, b.runePages.length - 1)];
  // Editing: the trees show your custom page, or else the lit collected page as the starting point; a click makes it your custom page. Needs the rune trees from Data Dragon.
  const rs = b.runeStats, custom = choose?.custom, onCustom = choose?.onCustom, base = onCustom && styles && page ? customFromPage(page, styles) : null;
  const view = onCustom && styles ? (custom ?? base) : null, missing = view ? customMissing(view) : 0, live = !!(custom && customPerkIds(custom));
  const sel = choose ? (custom ? null : choose.index) : shown;   // a custom page is lit instead of any collected page
  const chips = (b.runePages.length > 1 || (choose && b.runePages.length > 0)) && <div className={`flex flex-wrap gap-2 ${wide ? "justify-start" : "justify-center"}`}>{b.runePages.map((p, i) =>
      <button key={i} onClick={() => (choose ? choose.onPick(i) : setShown(i))} aria-pressed={sel === i} aria-label={choose ? `Rune page ${i + 1}, ${p.games} games` : undefined} className={`focus-ring rounded-lg border px-3 py-2 flex items-center gap-2.5 text-sm transition-colors ${sel === i ? "border-accent/60 bg-accent/15" : "border-line/10 hover:bg-raised/60"}`} title={`${names.get(p.perkIds[0])?.name ?? "Page"}: ${p.games} games`}>
        <GameIcon kind="rune" id={p.perkIds[0]} size={32} tooltip={false} /><span className="text-left leading-tight"><span className="block">{wr(p.wins, p.games)}</span><span className="block text-muted">{p.games.toLocaleString()} games</span></span></button>)}</div>;
  return (<div className={wide ? "w-full space-y-4" : `mx-auto w-full ${compact ? "space-y-3 max-w-[520px]" : "space-y-5 max-w-[640px]"}`}>
    {wide ? <div className="flex flex-wrap items-center gap-x-5 gap-y-2"><Heading>Runes</Heading>{chips}</div> : <><Heading>Runes</Heading>{chips}</>}
    {page && choose && choose.index === null && !custom && <div className="text-xs text-center text-muted" title="Pick a page to write it anyway.">Too few games for a default: Apex writes its own rune page unless you pick one.</div>}
    {custom && <div className="flex items-center justify-center gap-2 text-xs"><span className={live ? "text-good font-medium" : "text-muted"} title="Click runes and shards to change this page. It is written to the League client once it is complete.">{live ? "Your custom page" : `Custom page: ${missing} pick${missing === 1 ? "" : "s"} missing, not written yet`}</span>
      <button type="button" onClick={() => onCustom?.(null)} className="focus-ring rounded-md border border-line/10 px-2 py-1 text-muted hover:text-text hover:bg-raised/60">Back to collected pages</button></div>}
    {view && styles && <RuneGrid wide={wide} compact={compact}
      a={<RuneTree styleId={view.primaryStyleId} chosen={view.primary.filter((x): x is number => x !== null)} primary label="Primary runes" compact={compact} wide={wide} stats={rs}
        onStyle={(id) => onCustom!(setPrimaryStyle(view, styles, id))} onRune={(id, row) => onCustom!(pickPrimary(view, styles, row, id))} />}
      b={<RuneTree styleId={view.subStyleId} chosen={view.secondary.map((x) => x.id)} primary={false} label="Secondary runes" compact={compact} wide={wide} lockedStyleId={view.primaryStyleId} stats={rs}
        onStyle={(id) => onCustom!(setSecondaryStyle(view, styles, id))} onRune={(id) => onCustom!(pickSecondary(view, styles, id))} />}
      c={<Shards ids={view.shards} compact={compact} wide={wide} stats={rs} onShard={(row, id) => onCustom!(pickShard(view, row, id))} />} />}
    {page && !view && <RuneGrid wide={wide} compact={compact}
      a={<RuneTree styleId={page.primaryStyleId} chosen={page.perkIds.slice(0, 4)} primary label="Primary runes" compact={compact} wide={wide} stats={rs} />}
      b={<RuneTree styleId={page.subStyleId} chosen={page.perkIds.slice(4, 6)} primary={false} label="Secondary runes" compact={compact} wide={wide} stats={rs} />}
      c={<Shards ids={page.perkIds.slice(6)} compact={compact} wide={wide} stats={rs} />} />}
    {!page && (b.keystones.length > 0
      ? <div className="space-y-2">
          <div className="flex flex-wrap gap-4">{b.keystones.map((k) => <div key={k.id} className="flex items-center gap-2" title={`${names.get(k.id)?.name ?? "Keystone"}: ${k.games} games`}>
            <GameIcon kind="rune" id={k.id} size={40} tooltip={false} /><div className="text-xs leading-tight"><div>{wr(k.wins, k.games)}</div><div className="text-muted">{k.games.toLocaleString()} games</div></div></div>)}</div>
          <div className="text-xs text-muted" title={KEYSTONE_TIP}>Keystones only<span className="sr-only">. {KEYSTONE_TIP}</span></div>
        </div>
      : <div className="text-xs text-muted">No rune data for these filters yet.</div>)}
  </div>);
}

/** Why only keystones show: detail for the tooltip and screen readers. */
const KEYSTONE_TIP = "Full rune pages (all runes and shards) are stored for newly collected games only. They appear as the collector gathers more.";
