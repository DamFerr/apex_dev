import { useMemo, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { QUEUE_FILTERS, type QueueFilter, type Role } from "@apex/schema";
import { ChampLink, ChampIconLink } from "./ChampLink";
import { ROLE_LABEL, RoleIcon } from "./RoleIcon";
import { SkillRadarChart } from "./SkillRadar";
import { WinRateCell, LowChip, rate } from "./StatRows";
import { Chip, Skeleton, spring } from "./ui";
import { useMatchesFilling, useOverview, usePool, useRadar } from "../lib/api";
import { profilePath } from "../lib/nav";
import { useChampName } from "../lib/ddragon";
import { poolInsight, type PoolShape } from "../lib/poolInsight";
import { championPerformance, csPerMin, kdaOf, rolePerformance } from "../lib/profileStats";

/** Games the overview looks at: the player's latest finished games (read in pages of 20 by the API client). */
export const OVERVIEW_GAMES = 50;

function Panel({ title, games, badge, children }: { title: string; games: number; badge?: ReactNode; children: ReactNode }) {
  return (
    <section className="glass rounded-lg p-4" aria-label={title}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center min-w-0">
          <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-muted">{title}</h2>
          {badge}
        </div>
        <span className="text-xs text-muted tabular-nums" title={`Counted over the player's latest ${games} games. Win rates are adjusted for sample size.`}>{games} games</span>
      </div>
      {children}
    </section>);
}

/** Win rate (adjusted for sample size, with its raw value and range in the tooltip) and the W/L count, right aligned. */
function WinLoss({ wins, games }: { wins: number; games: number }) {
  const r = rate(wins, games);
  return (<div className="text-right leading-tight shrink-0">
    <WinRateCell value={r.adj} raw={r.raw} lo={r.lo} hi={r.hi} note={`${games} games`} />
    <div className="text-xs text-muted tabular-nums">{wins}W · {games - wins}L</div>
  </div>);
}

const RADAR_ROLES: Role[] = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];

/**
 * Skill radar (R.3, from `useRadar`): the latest games in one role against the collected Ranked Solo average of that role.
 * No role chosen = the API picks the most played one and the chip shows it. Empty state when there is no reference or under 3 scored axes.
 */
function RadarPanel({ id, queue }: { id: string; queue: QueueFilter }) {
  const [picked, setPicked] = useState<Role | undefined>();
  const r = useRadar(id, queue, picked), d = r.data, active = picked ?? d?.role ?? undefined;
  return (
    <Panel title="Skill radar" games={d?.games ?? 0} badge={d?.low ? <LowChip /> : undefined}>
      <div aria-busy={r.isPlaceholderData} className={`transition-opacity ${r.isPlaceholderData ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap gap-1.5 mb-3" role="group" aria-label="Radar role">
        {RADAR_ROLES.map((role) => <Chip key={role} active={active === role} onClick={() => setPicked(role)}>{ROLE_LABEL[role]}</Chip>)}
      </div>
      {r.isLoading && <Skeleton className="h-64" />}
      {r.isError && <div role="alert" className="text-sm text-bad">{(r.error as Error).message}</div>}
      {d && d.reference === null && <p className="text-sm text-muted">Not enough collected {active ? ROLE_LABEL[active] : "role"} games yet to compare with a rank average.</p>}
      {d && d.reference !== null && d.axes.length < 3 && <p className="text-sm text-muted">Too few measurable games in {active ? ROLE_LABEL[active] : "this role"} to draw a radar.</p>}
      {d && d.reference !== null && d.axes.length >= 3 && <>
        <SkillRadarChart radar={d} />
        <p className="mt-3 text-xs text-muted">Compared with the {d.reference.label} average ({d.reference.games} games), not who deserved to win. Dashed ring = that average. Vision is not shown: it is not collected yet.</p>
      </>}
      </div>
    </Panel>);
}

const SHAPE_LABEL: Record<PoolShape, string> = { focused: "Focused", balanced: "Balanced", wide: "Wide" };
const kPoints = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

/**
 * Champion pool chips (P3.1) for the top of Champion performance. All text is visible (no hover needed: the sidebar sits at the window edge and clips tooltips):
 * the spread of the latest 50 games of any queue (`usePool`, not the queue filter), a one-trick flag, and high-mastery champions not played in those games.
 * Describes what is played, not what is best. Renders nothing under 10 games (see `poolInsight`).
 */
function PoolChips({ id }: { id: string }) {
  const pool = usePool(id, OVERVIEW_GAMES), champName = useChampName();
  const p = useMemo(() => poolInsight(pool.data ?? []), [pool.data]);
  if (!p) return null;
  const share = Math.round(p.topShare * 100), top = Math.min(3, p.champions);
  return (
    <div className="mb-3 space-y-2" aria-label="Champion pool">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full bg-accent/15 text-accent text-xs font-semibold px-2 py-0.5" title={`${p.champions} different champions in the latest ${p.games} games, any queue`}>
          {SHAPE_LABEL[p.shape]} pool: {top} {top === 1 ? "champ" : "champs"} = {share}% of {p.games} games
        </span>
        {p.oneTrick && <span className="rounded-full bg-gold/15 text-gold text-xs font-semibold px-2 py-0.5">
          One-trick: {champName(p.oneTrick.champion)} ({p.oneTrick.games} of {p.games})
        </span>}
      </div>
      {p.dusty.length > 0 && <div>
        <div className="text-xs text-muted mb-1">High mastery, not played in those {p.games} games</div>
        <ul className="flex flex-wrap gap-1.5">
          {p.dusty.map((d) => (
            <li key={d.champion} className="flex items-center gap-1.5 rounded-full bg-white/5 pl-0.5 pr-2 py-0.5 text-xs" title={`${d.points.toLocaleString("en-US")} mastery points`}>
              <ChampIconLink id={d.champion} name={champName(d.champion)} size={20} />
              <ChampLink id={d.champion} name={champName(d.champion)} /><span className="text-muted tabular-nums">{kPoints(d.points)}</span>
            </li>))}
        </ul>
      </div>}
    </div>);
}

/**
 * Overview of a player's latest games for the profile: champion performance and role performance plus teammates seen twice (P.2, from `useOverview`).
 * Computed from the match list the backend already serves, for the queue chosen on the match history. `stacked` = two columns, for the Overview tab on narrow windows.
 */
export function ProfileSidebar({ id, queue, stacked = false }: { id: string; queue: QueueFilter; stacked?: boolean }) {
  const q = useMatchesFilling(id, OVERVIEW_GAMES, queue), o = useOverview(id, OVERVIEW_GAMES, queue), champName = useChampName();
  const { champs, roles, n } = useMemo(() => {
    const ms = q.data ?? [];
    return { champs: championPerformance(ms).slice(0, 6), roles: rolePerformance(ms), n: ms.length };
  }, [q.data]);
  const queueLabel = QUEUE_FILTERS.find((f) => f.key === queue)?.label ?? "";
  const top = Math.max(1, ...roles.map((r) => r.games));
  return (
    <aside aria-label="Performance overview" aria-busy={q.isPlaceholderData || q.isFilling} className={`transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""} ${stacked ? "grid grid-cols-2 gap-4 mt-4 items-start" : "space-y-4"}`}>
      {q.isLoading && <><Skeleton className="h-64" /><Skeleton className="h-48" /></>}
      {q.isError && <div role="alert" className="glass rounded-lg p-4 text-sm text-bad">{(q.error as Error).message}</div>}
      {q.isSuccess && !q.isPlaceholderData && n === 0 && <div className="glass rounded-lg p-4 text-sm text-muted">No {queueLabel} games in the latest history to summarise.</div>}
      {n > 0 && <>
        <Panel title="Champion performance" games={n}>
          <PoolChips key={id} id={id} />
          <ul className="space-y-1">
            {champs.map((c) => {
              const name = champName(c.champion), kda = kdaOf(c.kills, c.deaths, c.assists), cs = csPerMin(c.cs, c.seconds);
              return (<li key={c.champion} className="flex items-center gap-3 min-h-12">
                <ChampIconLink id={c.champion} name={name} size={36} />
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="text-sm font-medium truncate"><ChampLink id={c.champion} name={name} /></div>
                  <div className="text-xs text-muted tabular-nums" title={`${(c.kills / c.games).toFixed(1)} / ${(c.deaths / c.games).toFixed(1)} / ${(c.assists / c.games).toFixed(1)} per game, ${c.games} games`}>
                    {kda === null ? "Perfect" : kda.toFixed(1)} KDA · {cs.toFixed(1)} CS/min</div>
                </div>
                <WinLoss wins={c.wins} games={c.games} />
              </li>);
            })}
          </ul>
        </Panel>
        <Panel title="Role performance" games={roles.reduce((s, r) => s + r.games, 0)}>
          <ul className="space-y-1">
            {roles.map((r) => (
              <li key={r.role} className="relative flex items-center gap-3 min-h-12 px-2 rounded-md overflow-hidden">
                <motion.div aria-hidden className="absolute inset-0 origin-left bg-accent/10" initial={false} animate={{ scaleX: r.games / top }} transition={spring} />
                <span className="relative"><RoleIcon role={r.role} size={22} decorative /></span>
                <div className="relative min-w-0 flex-1 leading-tight">
                  <div className="text-sm font-medium">{ROLE_LABEL[r.role]}</div>
                  <div className="text-xs text-muted tabular-nums">{r.games} games</div>
                </div>
                <div className="relative"><WinLoss wins={r.wins} games={r.games} /></div>
              </li>))}
          </ul>
        </Panel>
        <RadarPanel key={id} id={id} queue={queue} />
        {o.isLoading && <Skeleton className="h-48" />}
        {o.isError && <div role="alert" className="glass rounded-lg p-4 text-sm text-bad">{(o.error as Error).message}</div>}
        {o.isSuccess && o.data.playedWith.length > 0 && (
          <Panel title="Played with" games={o.data.games}>
            <ul className="space-y-1">
              {o.data.playedWith.map((m) => (
                <li key={m.riotId ?? m.name} className="flex items-center gap-3 min-h-12">
                  <div className="min-w-0 flex-1 leading-tight">
                    {m.riotId
                      ? <Link to={profilePath(m.riotId)} className="focus-ring rounded text-sm font-medium truncate block hover:underline" title={`Open ${m.riotId}`}>{m.name}</Link>
                      : <div className="text-sm font-medium truncate">{m.name}</div>}
                    <div className="text-xs text-muted tabular-nums">{m.games} games together</div>
                  </div>
                  <WinLoss wins={m.wins} games={m.games} />
                </li>))}
            </ul>
          </Panel>)}
        <p className={`text-xs text-muted ${stacked ? "col-span-2" : ""}`}>Latest {n}{q.isFilling ? ` of ${OVERVIEW_GAMES}` : ""} {queueLabel} games{q.isFilling ? ", still loading" : ", the queue chosen under Match history"}. Win rates are adjusted for small samples; hover one for the raw rate and its range.</p>
      </>}
    </aside>);
}
