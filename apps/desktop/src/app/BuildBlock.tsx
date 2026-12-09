import { Fragment, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import type { BlockItem, BuildBlockType, Role } from "@apex/schema";
import { placeFlash, SPELL_NAMES } from "@apex/lcu-core";
import { RunesColumn, SkillBlock } from "./BuildPanel";
import { GameIcon } from "../components/GameIcon";
import { Chip, Skeleton } from "../components/ui";
import { pct, rate, LowBadge, Wpa, wrClass } from "../components/StatRows";
import { useChampionBuild } from "../lib/api";
import { useUi } from "../lib/store";

type Sort = "common" | "winrate";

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

/** Items without a build path: each with win rate, WPA and games. */
function ItemGrid({ items }: { items: BlockItem[] }) {
  return (<div className="flex flex-wrap items-start gap-x-2 gap-y-3">{items.map((it) =>
    <div key={it.id} className="flex flex-col items-center gap-1 w-[58px] text-[11px] leading-none" title={`${it.name}: ${it.games} games`}>
      <GameIcon kind="item" id={it.id} name={it.name} size={34} />
      <WinRate wins={it.wins} games={it.games} />{it.wpa && <Wpa w={it.wpa} />}<span className="text-muted">{it.games.toLocaleString()}</span><LowBadge games={it.games} />
    </div>)}</div>);
}

function ItemsColumn({ t }: { t: BuildBlockType }) {
  const { starter, order, items } = t;
  return (<div className="space-y-4" aria-label="Items of this build">
    {starter && <Section title="Starter" hint="The most common exact start set, from games with a match timeline" stat={starter}>
      <div className="flex flex-wrap gap-2">{starter.items.map((i) => <GameIcon key={i.id} kind="item" id={i.id} name={i.name} count={i.count} size={34} />)}</div>
    </Section>}
    {order && <Section title="Build order" hint="Components (small) and finished items in the order they are usually bought" stat={order}>
      <ol className="flex flex-wrap items-center gap-x-0.5 gap-y-2">{order.steps.map((s, i) => <li key={i} data-kind={s.kind} className="inline-flex items-center gap-0.5">
        <span className={`inline-flex rounded-md ${s.kind === "item" ? "ring-1 ring-gold/70" : ""}`}><GameIcon kind="item" id={s.id} name={s.name} count={s.count} size={s.kind === "item" ? 36 : 26} /></span>
        {i < order.steps.length - 1 && <ChevronRight size={12} className="text-muted/70 shrink-0" aria-hidden />}</li>)}</ol>
    </Section>}
    {!order && <p className="text-xs text-muted">{t.timelineGames ? "Not enough finished items in timeline games for a build order." : "No timeline games yet: no start or build order."}</p>}
    {items.rest.length > 0 && <Section title="Then" hint={`Most played of the other items; games of this build usually fill ${items.restSlots} more slot${items.restSlots === 1 ? "" : "s"}`}><ItemGrid items={items.rest} /></Section>}
    {items.bootsOptions.length > 0 && <Section title="Boots options" hint="Other boots players of this build ended with"><ItemGrid items={items.bootsOptions} /></Section>}
    {items.situational.length > 0 && <Section title="Situational" hint="Every other legendary item players of this build kept"><ItemGrid items={items.situational} /></Section>}
    <p className="text-[11px] text-muted" title="WPA = win probability added, in percentage points, vs games without the item of the same length and number of finished items. A link, not proof.">Under each item: win rate, WPA, games. A link, not proof.</p>
  </div>);
}

function Spells({ t }: { t: BuildBlockType }) {
  const flashSlot = useUi((s) => s.flashSlot);
  if (!t.spellPairs.length) return null;
  return (<div className="space-y-2 shrink-0">
    <h3 className="text-[1rem] leading-6 font-semibold font-display">Summoner spells</h3>
    {t.spellPairs.slice(0, 2).map((p) => { const ids = placeFlash([p.ids[0]!, p.ids[1]!], flashSlot);
      return <div key={p.ids.join()} role="group" aria-label={`Summoner spells ${ids.map((i) => SPELL_NAMES[i] ?? i).join(" + ")}`} className="flex items-center gap-3 rounded-lg border border-line/5 bg-raised/40 px-3 py-2">
        <span className="inline-flex gap-1.5">{ids.map((i) => <GameIcon key={i} kind="spell" id={i} size={30} />)}</span>
        <WinRate wins={p.wins} games={p.games} /><span className="text-xs text-muted">{p.games.toLocaleString()} games<LowBadge games={p.games} /></span></div>; })}
  </div>);
}

/** The icons that tell build types apart at a glance: keystone and the ordered items. */
function TypeIcons({ t }: { t: BuildBlockType }) {
  const key = t.runePages[0]?.perkIds[0] ?? t.keystones[0]?.id;
  return (<span className="flex flex-wrap items-center gap-1">{key && <GameIcon kind="rune" id={key} size={22} />}
    {t.order?.slots.slice(0, 4).map((s) => <GameIcon key={s.id} kind="item" id={s.id} name={s.name} size={22} />)}</span>);
}

/** The build block (K): build types on the left, runes in the middle, items on the right, spells and skill order underneath. `role` is the page's role switch. */
export function BuildBlock({ id, role }: { id: string; role?: Role }) {
  const { data, isLoading, isError } = useChampionBuild(id, role), [sort, setSort] = useState<Sort>("common"), [picked, setPicked] = useState("");
  const blocks = data?.blocks;
  if (!blocks?.types.length) return (<section className="glass rounded-lg p-4" aria-label="Build block">
    {isLoading ? <Skeleton className="h-64" /> : <p className="text-sm text-muted">{isError ? "The build could not be loaded from the backend." : "No build data for these filters yet."}</p>}
  </section>);
  const sorted = blocks.order[sort].flatMap((tid) => blocks.types.find((t) => t.id === tid) ?? []);
  const t = sorted.find((x) => x.id === picked) ?? sorted[0] ?? blocks.types[0]!;
  return (<section className="glass rounded-lg p-4" aria-label="Build block">
    <div className="grid gap-x-6 gap-y-5 items-start grid-cols-[190px_minmax(0,1fr)] min-[1400px]:grid-cols-[190px_minmax(0,640px)_minmax(380px,1fr)]">
      <div className="space-y-2" role="group" aria-label="Build types">
        <div className="flex gap-1.5">{([["common", "Common"], ["winrate", "Win rate"]] as const).map(([k, l]) => <Chip key={k} active={sort === k} onClick={() => { setSort(k); setPicked(""); }}>{l}</Chip>)}</div>
        <ul className="space-y-1.5">{sorted.map((x) => <li key={x.id}><button onClick={() => setPicked(x.id)} aria-pressed={x.id === t.id}
          className={`focus-ring w-full text-left rounded-lg border p-2.5 space-y-1.5 transition-colors ${x.id === t.id ? "border-accent/60 bg-accent/15" : "border-line/10 hover:bg-raised/60"}`}>
          <span className="flex items-baseline justify-between gap-2 text-sm"><span className="font-display font-semibold">{x.label}</span><WinRate wins={x.wins} games={x.games} /></span>
          <span className="block text-[11px] text-muted" title={`${x.timelineGames.toLocaleString()} of them have a timeline: starter and build order come from those`}>{x.games.toLocaleString()} games<LowBadge games={x.games} /></span>
          <TypeIcons t={x} />
        </button></li>)}</ul>
      </div>
      <Fragment key={t.id}>
        <div className="min-w-0"><RunesColumn b={t} /></div>
        <div className="min-w-0 col-start-2 min-[1400px]:col-start-3 min-[1400px]:row-start-1 min-[1400px]:row-span-2"><ItemsColumn t={t} /></div>
        <div className="col-span-2 flex flex-wrap items-start gap-6 min-[1400px]:row-start-2">
          <Spells t={t} />
          {t.skillOrder && <div className="flex-1 min-w-[420px]"><SkillBlock id={id} b={t} /></div>}
        </div>
      </Fragment>
    </div>
  </section>);
}
