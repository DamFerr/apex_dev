import { Fragment, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { BlockItem, BuildBlockType, Role } from "@apex/schema";
import { placeFlash, SPELL_NAMES } from "@apex/lcu-core";
import { RunesColumn } from "./RunesColumn";
import { SkillBlock } from "./SkillBlock";
import { GameIcon } from "../components/GameIcon";
import { Chip, Skeleton } from "../components/ui";
import { pct, rate, LowBadge, Wpa, wrClass } from "../components/StatRows";
import { useChampionBuild } from "../lib/api";
import { useUi } from "../lib/store";
import type { PickSetup } from "../lib/pickSetup";
import { sampleBadge } from "@apex/stats-core";

type Sort = "common" | "winrate";
/** Draft setup page: the lit build type, rune page and spell pair are what the import writes; a click reports the new choice. */
export interface BlockPick { sel: PickSetup; variantId: string | null; runeIndex: number | null; spellIndex: number | null; onChange: (next: PickSetup) => void }
/** Cards (champion page and draft setup page, L.7): solid `surface` (about 4% lighter than the canvas) with the 6% hairline border. */
/** The Situational list can hold every non-core item (K.9): show this many solid ones, the rest wait behind a button. */
const SITUATIONAL_SHOWN = 12;
const CARD_ELEVATED = "rounded-lg border border-line/[0.06] bg-surface p-3";

function WinRate({ wins, games }: { wins: number; games: number }) {
  const s = rate(wins, games);
  return <span className={`tabular-nums font-medium ${wrClass(s.adj)}`} title={`Raw ${pct(s.raw)} · 95% ${pct(s.lo, 0)}–${pct(s.hi, 0)}`}>{pct(s.adj)}</span>;
}

/** A titled part of the items column; `stat` is the win rate and games of exactly what is shown under it. */
function Section({ title, hint, stat, children }: { title: string; hint: string; stat?: { wins: number; games: number }; children: ReactNode }) {
  return (<section aria-label={title} className="space-y-2">
    <div className="flex items-baseline justify-between gap-2">
      <h3 className="text-sm text-muted" title={hint}>{title}<span className="sr-only">: {hint}</span></h3>
      {stat && <span className="text-xs inline-flex items-baseline gap-1.5"><WinRate {...stat} /><span className="text-muted">{stat.games.toLocaleString()} games</span><LowBadge games={stat.games} /></span>}
    </div>
    {children}
  </section>);
}

/** Items without a build path: each with win rate, WPA and games. Items under the "low data" line, and anything past `limit`
 *  (most played come first), wait behind a button (unless there are no solid items to show). */
function ItemGrid({ items, limit = Infinity }: { items: BlockItem[]; limit?: number }) {
  const [all, setAll] = useState(false), solid = items.filter((i) => sampleBadge(i.games) !== "low");
  const base = solid.length ? solid : items, collapsed = base.slice(0, limit), shown = all ? items : collapsed;
  const hidden = items.length - collapsed.length, capped = base.length > collapsed.length;   // capped: solid items were cut off, not only rare ones
  return (<div className="flex flex-wrap items-start gap-x-2 gap-y-3">{shown.map((it) =>
    <div key={it.id} className="flex flex-col items-center gap-1 w-[58px] text-[11px] leading-none" title={`${it.name}: ${it.games} games`}>
      <GameIcon kind="item" id={it.id} name={it.name} size={34} />
      <WinRate wins={it.wins} games={it.games} />{it.wpa && <Wpa w={it.wpa} />}<span className="text-muted">{it.games.toLocaleString()}</span><LowBadge games={it.games} compact />
    </div>)}
    {hidden > 0 && <button onClick={() => setAll(!all)} aria-expanded={all} className="focus-ring self-center rounded-md border border-line/10 px-2 py-1.5 text-[11px] text-muted hover:text-text hover:bg-raised/60" title={capped ? "The less played items" : "Items with too few games to say much"}>{all ? (capped ? "Show fewer" : "Hide rare") : `+${hidden} ${capped ? "more" : "rare"}`}</button>}
  </div>);
}

function ItemsColumn({ t }: { t: BuildBlockType }) {
  const { starter, order, items } = t;
  return (<div className="space-y-4" aria-label="Items of this build">
    {starter && <Section title="Starter" hint="The most common exact start set, from games with a match timeline" stat={starter}>
      <div className="flex flex-wrap gap-2">{starter.items.map((i) => <GameIcon key={i.id} kind="item" id={i.id} name={i.name} count={i.count} size={34} />)}</div>
    </Section>}
    {order && <Section title="Build order" hint="Components (small) and finished items in the order they are usually bought. Under each finished item: win rate, WPA, games of this build" stat={order}>
      <ol className="flex flex-wrap items-start gap-x-0.5 gap-y-3">{order.steps.map((s, i) => <li key={i} data-kind={s.kind} className="inline-flex items-start gap-0.5">
        {s.kind === "item"
          ? <div className="flex flex-col items-center gap-1 w-[58px] text-[11px] leading-none" title={s.stat ? `${s.name}: ${s.stat.games} games of this build` : s.name}>
            <span className="inline-flex rounded-md ring-1 ring-gold/70"><GameIcon kind="item" id={s.shownId ?? s.id} name={s.name} count={s.count} size={36} /></span>
            {s.stat && <><WinRate wins={s.stat.wins} games={s.stat.games} />{s.stat.wpa && <Wpa w={s.stat.wpa} />}<span className="text-muted">{s.stat.games.toLocaleString()}</span><LowBadge games={s.stat.games} compact /></>}</div>
          : <span className="inline-flex mt-[5px]"><GameIcon kind="item" id={s.shownId ?? s.id} name={s.name} count={s.count} size={26} /></span>}
        {i < order.steps.length - 1 && <ChevronRight size={12} className={`text-muted/70 shrink-0 ${s.kind === "item" ? "mt-3" : "mt-2.5"}`} aria-hidden />}</li>)}</ol>
    </Section>}
    {!order && <p className="text-xs text-muted">{t.timelineGames ? "Not enough finished items in timeline games for a build order." : "No timeline games yet: no start or build order."}</p>}
    {items.rest.length > 0 && <Section title="Then" hint={`Most played of the other items; games of this build usually fill ${items.restSlots} more slot${items.restSlots === 1 ? "" : "s"}`}><ItemGrid items={items.rest} /></Section>}
    {items.bootsOptions.length > 0 && <Section title="Boots options" hint="Other boots players of this build ended with"><ItemGrid items={items.bootsOptions} /></Section>}
    {items.situational.length > 0 && <Section title="Situational" hint="Every other legendary item players of this build kept"><ItemGrid items={items.situational} limit={SITUATIONAL_SHOWN} /></Section>}
    <p className="text-[11px] text-muted" title="WPA = win probability added, in percentage points, vs games without the item of the same length and number of finished items. A link, not proof.">Under each item: win rate, WPA, games. A link, not proof.</p>
  </div>);
}

function Spells({ t, pick }: { t: BuildBlockType; pick?: BlockPick }) {
  const flashSlot = useUi((s) => s.flashSlot);
  if (!t.spellPairs.length) return null;
  const row = "flex items-center gap-2 rounded-lg border px-2 py-2 w-full text-left ";
  return (<div className="space-y-2">
    <h3 className="text-[1rem] leading-6 font-semibold font-display">Spells</h3>
    {t.spellPairs.slice(0, 2).map((p, i) => {
      const ids = placeFlash([p.ids[0]!, p.ids[1]!], flashSlot);
      const inner = <><span className="inline-flex gap-1">{ids.map((s) => <GameIcon key={s} kind="spell" id={s} size={28} />)}</span>
        <span className="ml-auto text-right leading-tight text-sm"><WinRate wins={p.wins} games={p.games} /><span className="flex flex-wrap items-center justify-end gap-y-1 text-[11px] text-muted"><span className="whitespace-nowrap">{p.games.toLocaleString()} games</span><LowBadge games={p.games} /></span></span></>;
      return pick
        ? <button key={p.ids.join()} onClick={() => pick.onChange({ ...pick.sel, spellPair: i })} aria-pressed={pick.spellIndex === i} aria-label={`Spell pair ${i + 1}, ${p.games} games`} className={`focus-ring transition-colors ${row}${pick.spellIndex === i ? "border-accent/60 bg-accent/15" : "border-line/10 hover:bg-raised/60"}`}>{inner}</button>
        : <div key={p.ids.join()} role="group" aria-label={`Summoner spells ${ids.map((s) => SPELL_NAMES[s] ?? s).join(" + ")}`} className={`${row}border-line/5 bg-raised/40`}>{inner}</div>;
    })}
  </div>);
}

/** The icons that tell build types apart at a glance: keystone and the ordered items. */
function TypeIcons({ t }: { t: BuildBlockType }) {
  const key = t.runePages[0]?.perkIds[0] ?? t.keystones[0]?.id;
  return (<span className="flex flex-wrap items-center gap-1">{key && <GameIcon kind="rune" id={key} size={22} />}
    {t.order?.slots.slice(0, 4).map((s) => <GameIcon key={s.id} kind="item" id={s.shownId ?? s.id} name={s.name} size={22} />)}</span>);
}

const SORTS = [["common", "Common"], ["winrate", "Win rate"]] as const;
/** One build type: label and win rate, games, and the icons that tell it apart. */
function TypeButton({ x, on, onClick }: { x: BuildBlockType; on: boolean; onClick: () => void }) {
  return (<button onClick={onClick} aria-pressed={on} aria-label={`${x.label} build, ${x.games} games`}
    className={`focus-ring w-full text-left rounded-lg border p-2.5 space-y-1.5 transition-colors ${on ? "border-accent/60 bg-accent/15" : "border-line/10 hover:bg-raised/60"}`}>
    <span className="flex items-baseline justify-between gap-2 text-sm"><span className="font-display font-semibold">{x.label}</span><WinRate wins={x.wins} games={x.games} /></span>
    <span className="block text-[11px] text-muted" title={`${x.timelineGames.toLocaleString()} of them have a timeline: starter and build order come from those`}>{x.games.toLocaleString()} games<LowBadge games={x.games} /></span>
    <TypeIcons t={x} />
  </button>);
}

/** The build block (K, L.1): build types strip on top, runes + spells + skill order left, items right (champion page); the setup page keeps types left. `role` is the page's role switch. */
export function BuildBlock({ id, role, pick }: { id: string; role?: Role; pick?: BlockPick }) {
  const { data, isLoading, isError } = useChampionBuild(id, role, !pick), [sort, setSort] = useState<Sort>("common"), [picked, setPicked] = useState("");
  const blocks = data?.blocks;
  if (!blocks?.types.length) return (<section className="glass rounded-lg p-4" aria-label="Build block">
    {isLoading ? <Skeleton className="h-64" /> : <p className="text-sm text-muted">{isError ? "The build could not be loaded from the backend." : "No build data for these filters yet."}</p>}
  </section>);
  const sorted = blocks.order[sort].flatMap((tid) => blocks.types.find((t) => t.id === tid) ?? []);
  const t = (pick ? blocks.types.find((x) => x.id === pick.variantId) : sorted.find((x) => x.id === picked) ?? sorted[0]) ?? blocks.types[0]!;
  // Wide (champion page): two clean columns, runes + spells + skill order left (~65%), items right (~35%), each module an elevated card on the canvas.
  // The setup page has the draft panel beside the block, so it keeps the old two-column layout inside one glass panel.
  const wide = !pick;
  const card = CARD_ELEVATED;
  const runes = <RunesColumn b={t} compact wide={wide} choose={pick && { index: pick.runeIndex, onPick: (i) => pick.onChange({ ...pick.sel, runePage: i, customRunes: undefined }), custom: pick.sel.customRunes, onCustom: (c) => pick.onChange({ ...pick.sel, customRunes: c ?? undefined }) }} />;
  const spells = <Spells t={t} pick={pick} />;
  const skills = t.skillOrder ? <SkillBlock id={id} b={t} /> : <p className="text-sm text-muted">No skill order yet.</p>;
  if (wide) return (<section className="space-y-3" aria-label="Build block">
    <div className={`${card} space-y-2`} role="group" aria-label="Build types">
      <div className="flex flex-wrap items-center gap-1.5"><span className="text-xs text-muted mr-1">Build</span>{SORTS.map(([k, l]) => <Chip key={k} active={sort === k} onClick={() => { setSort(k); setPicked(""); }}>{l}</Chip>)}</div>
      <ul className="grid gap-2 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">{sorted.map((x) => <li key={x.id}><TypeButton x={x} on={x.id === t.id} onClick={() => setPicked(x.id)} /></li>)}</ul>
    </div>
    <Fragment key={t.id}>
      <div className="grid gap-3 grid-cols-1 min-[1400px]:grid-cols-[minmax(0,65fr)_minmax(360px,35fr)]">
        <div className="flex flex-col gap-3 min-w-0">
          <div className={`${card} min-w-0`}>{runes}</div>
          <div className="grid gap-3 grid-cols-[210px_minmax(0,1fr)] min-w-0">
            <div className={`${card} min-w-0`}>{spells}</div>
            <div className={`${card} min-w-0`}>{skills}</div>
          </div>
        </div>
        <div className={`${card} min-w-0`}><ItemsColumn t={t} /></div>
      </div>
    </Fragment>
  </section>);
  return (<section aria-label="Build block">
    <div className="grid gap-3 grid-cols-[210px_minmax(0,1fr)]">
      <div className={`${card} space-y-2`} role="group" aria-label="Build types">
        <div className="flex gap-1.5">{SORTS.map(([k, l]) => <Chip key={k} active={sort === k} onClick={() => { setSort(k); setPicked(""); }}>{l}</Chip>)}</div>
        <ul className="space-y-1.5">{sorted.map((x) => <li key={x.id}><TypeButton x={x} on={x.id === t.id} onClick={() => (pick ? pick.onChange({ variantId: x.id }) : setPicked(x.id))} /></li>)}</ul>
      </div>
      <Fragment key={t.id}>
        <div className={`${card} min-w-0`}>{runes}</div>
        <div className={`${card} min-w-0 col-span-2`}><ItemsColumn t={t} /></div>
        <div className="contents">
          <div className={`${card} min-w-0`}>{spells}</div>
          <div className={`${card} min-w-0`}>{skills}</div>
        </div>
      </Fragment>
    </div>
  </section>);
}
