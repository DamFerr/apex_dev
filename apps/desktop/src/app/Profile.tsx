import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { TierIcon } from "../components/TierIcon";
import { ChampIcon } from "../components/ChampIcon";
import { LoadoutIcons } from "../components/LoadoutIcons";
import { MatchFilterChips, QueueFilterChips } from "../components/MatchRow";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { isQueueFilter, QUEUE_FILTERS } from "@apex/schema";
import { Chip, ProgressRing, Skeleton } from "../components/ui";
import { lpRing, rankTitle } from "../lib/lpRing";
import { CUTOFF_HINT, useApexRing } from "../lib/useApexRing";
import { keepSameId, matchPagesQuery, prefetchProfile, usePool, useScope, useSummoner } from "../lib/api";
import { profileIconUrl, useChampName, useDdVersion } from "../lib/ddragon";
import type { RankInfo } from "@apex/schema";
import { useUi } from "../lib/store";
import { Tabs } from "../components/Tabs";
import { ChampionsTab } from "./ChampionsTab";
import { MasteryTab } from "./ProfileTabs";
import { LpHistoryTab } from "./LpHistory";
import { LiveGameView } from "./LiveGameView";
import { RiotIdPrompt } from "../components/RiotIdPrompt";
import { ExpandableMatchRow } from "../components/MatchDetail";
import { ProfileSidebar } from "../components/ProfileSidebar";
import { useMediaQuery } from "../lib/useMediaQuery";

/** Profile icon from Data Dragon with the summoner level as a badge; a neutral tile while the version or icon is missing. */
function ProfileIcon({ iconId, level }: { iconId?: number; level?: number }) {
  const v = useDdVersion(), [failed, setFailed] = useState(false);
  return (<div className="relative shrink-0" style={{ width: 72, height: 72 }}>
    {v.data && iconId && !failed
      ? <img src={profileIconUrl(v.data, iconId)} alt="" width={72} height={72} onError={() => setFailed(true)} className="rounded-xl border border-line/10" />
      : <div className="w-full h-full rounded-xl bg-raised border border-line/10" aria-hidden />}
    {level ? <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-raised border border-line/20 px-2 text-[0.6875rem] font-semibold tabular-nums"><span className="sr-only">Level </span>{level}</span> : null}
  </div>);
}

/**
 * One card per ranked queue, the same layout for both: queue name, LP ring, emblem, rank, record and win rate.
 * Under 50 games the win rate carries a "low data" badge. Unranked keeps the same shape with an empty ring, so the pair never looks lopsided.
 */
function RankCard({ label, rank, ring, gold }: { label: string; rank: RankInfo | null; ring: (ReturnType<typeof lpRing> & { note?: string | null }) | null; gold: boolean }) {
  const games = rank ? rank.wins + rank.losses : 0, wr = games ? Math.round((rank!.wins / games) * 100) : 0;
  return (<section className="glass rounded-lg p-5 flex items-center gap-4 min-w-0" aria-label={label}>
    {rank && ring ? <><ProgressRing value={ring.value} tone={gold ? "gold" : "accent"} aria={ring.label} text={`${rank.lp} LP`} /><TierIcon tier={rank.tier} division={rank.division} size={44} /></>
      : <ProgressRing value={0} tone="accent" aria="Unranked" text="—" />}
    <div className="min-w-0">
      <h2 className="text-xs text-muted">{label}</h2>
      <div className="font-display text-xl font-semibold">{rank ? rankTitle(rank.tier, rank.division) : "Unranked"}</div>
      {rank && <div className="text-xs text-muted tabular-nums">{rank.wins}W {rank.losses}L · {wr}%{games < 50 && <span className="ml-1 rounded-full bg-raised px-1.5 py-0.5 text-[0.625rem]" title="Under 50 games: the win rate says little yet.">low data</span>}</div>}
      {ring?.note && <div className="text-xs text-muted" title={CUTOFF_HINT}>{ring.note}</div>}
    </div>
  </section>);
}

type ProfileTab = "matches" | "champions" | "overview" | "lp" | "mastery" | "live";

export function Profile() {
  const { riotId } = useParams(), me = useUi((s) => s.myRiotId), id = riotId ? decodeURIComponent(riotId) : me;
  const recent = useUi((s) => s.recent), nav = useNavigate();
  const sum = useSummoner(id);
  const [filter, setFilter] = useState<"all" | "win" | "loss">("all");
  const queue = ((q) => (isQueueFilter(q) ? q : "all"))(useUi((s) => s.queueFilter)), setUi = useUi((s) => s.patch);
  const mf = useUi((s) => s.matchFilter), champName = useChampName(), pool = usePool(id);
  // A champion filter belongs to your own pool: drop it (keep the role) when another player's profile opens or closes. Your own profile and Home share the filter.
  useEffect(() => {
    const dropChampion = () => { const { matchFilter, patch } = useUi.getState(); if (matchFilter.champion) patch({ matchFilter: matchFilter.role ? { role: matchFilter.role } : {} }); };
    if (id !== me) dropChampion();
    return () => { if (id !== me) dropChampion(); };
  }, [id, me]);
  const poolChamps = [...(pool.data ?? [])].map((p) => ({ id: p.champion, name: champName(p.champion) })).sort((a, b) => a.name.localeCompare(b.name));
  const [open, setOpen] = useState<string | null>(null);
  // Wide windows show the overview (champion performance, role performance, played with) as a sidebar that starts level with the tabs (below the name and rank card); narrower ones get it as an Overview tab, so the match rows keep their room.
  const wide = useMediaQuery("(min-width: 1600px)");
  const [tabRaw, setTab] = useState<ProfileTab>("matches"), tab: ProfileTab = wide && tabRaw === "overview" ? "matches" : tabRaw;
  const tabs: { key: ProfileTab; label: string }[] = [{ key: "matches", label: "Match history" }, ...(wide ? [] : [{ key: "overview" as const, label: "Overview" }]), { key: "champions", label: "Champions" }, { key: "lp", label: "LP history" }, { key: "mastery", label: "Mastery" }, { key: "live", label: "Live game" }];
  const scope = useScope(), q = useInfiniteQuery({ ...matchPagesQuery(scope, id, queue, mf), enabled: !!id, placeholderData: keepSameId(scope, id) });
  const qc = useQueryClient();
  // Opening a profile starts the season sync and warms the first match page (other queue tabs are warmed on hover, below).
  useEffect(() => { if (sum.isSuccess && id) void prefetchProfile(qc, scope, id, queue, mf); }, [sum.isSuccess, id, scope, qc]);   // eslint-disable-line react-hooks/exhaustive-deps
  const all = q.data?.pages.flatMap((p) => p.items) ?? [];
  const items = all.filter((m) => filter === "all" || (filter === "win") === m.win);
  const sentinel = useRef<HTMLDivElement>(null);
  const { isFetchingNextPage, fetchNextPage } = q, hasNextPage = q.hasNextPage && !q.isPlaceholderData;
  useEffect(() => {
    const el = sentinel.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && hasNextPage && !isFetchingNextPage) fetchNextPage(); }, { rootMargin: "800px" });
    io.observe(el); return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, tab]);
  const r = sum.data?.rank, ring = useApexRing(r, sum.data?.platform);
  const flex = sum.data?.flex, flexRing = flex ? lpRing(flex.tier, flex.lp) : null;
  const account = sum.data ? [sum.data.level ? `Level ${sum.data.level}` : "", sum.data.platform?.toUpperCase() ?? ""].filter(Boolean).join(" · ") : "";
  if (!id) return (<>
    <h1 className="font-display text-3xl font-semibold tracking-tight mb-1">Profile</h1>
    <p className="text-sm text-muted mb-6">Press Ctrl+K to search any Name#TAG, or add your own Riot ID.</p>
    <RiotIdPrompt />
  </>);
  return (<div>
    <div className="flex items-start justify-between gap-6 mb-6">
      <div className="flex items-center gap-4"><ProfileIcon iconId={sum.data?.iconId} level={sum.data?.level} /><div><h1 className="font-display text-3xl font-semibold tracking-tight">{id}</h1>
        <p className="text-sm text-muted mt-1">{account}{riotId ? "" : `${account ? ". " : ""}Showing your account, detected from the League client. Press Ctrl+K to search any Name#TAG.`}</p></div></div>
      <div>
        <div className="flex gap-2 flex-wrap justify-end">{recent.map((x) => <Chip key={x} onClick={() => nav(`/profile/${encodeURIComponent(x)}`)}>{x}</Chip>)}</div></div>
    </div>
    {sum.isError ? <div className="glass rounded-lg p-8 text-sm text-bad">{(sum.error as Error).message}</div> : <>
      {sum.data ? <div className="grid grid-cols-2 gap-4 max-w-3xl">
        <RankCard label="Ranked Solo/Duo" rank={r ?? null} ring={ring} gold={!!ring?.full} />
        {/* Flex has no Master+ cut-offs: those are Solo-ladder numbers (Master+ = full gold ring). `undefined` = older cached answer without the field. */}
        {sum.data.flex !== undefined && <RankCard label="Ranked Flex" rank={sum.data.flex} ring={flexRing} gold={!!flexRing?.apex} />}
      </div> : <Skeleton className="h-28 max-w-3xl" />}
      <div className={wide ? "mt-6 grid grid-cols-[minmax(0,1fr)_20rem] gap-6 items-start" : "mt-6"}><div className="min-w-0">
      <Tabs id="profile" value={tab} onChange={setTab} tabs={tabs} />
      {tab === "overview" && <ProfileSidebar id={id} queue={queue} stacked />}
      {tab === "champions" && <ChampionsTab key={id} id={id} queue={queue} onQueue={(k) => { setUi({ queueFilter: k }); setOpen(null); }} />}
      {tab === "mastery" && <MasteryTab id={id} />}
      {tab === "live" && <div className="mt-4"><LiveGameView id={id} refresh /></div>}
      {tab === "lp" && <LpHistoryTab id={id} />}
      {tab === "matches" && <>
      <div className="mt-4"><QueueFilterChips value={queue} onChange={(k) => { setUi({ queueFilter: k }); setOpen(null); }} onHover={(k) => void qc.prefetchInfiniteQuery({ ...matchPagesQuery(scope, id, k, mf), pages: 1 })} /></div>
      <div className="mt-3"><MatchFilterChips value={mf} champions={poolChamps} onChange={(f) => { setUi({ matchFilter: f }); setOpen(null); }} /></div>
      <div className="flex items-center gap-2 mt-3 mb-3" role="group" aria-label="Result filter">
        {(["all", "win", "loss"] as const).map((f) => <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>{f === "all" ? "All" : f === "win" ? "Wins" : "Losses"}</Chip>)}
        <span className="text-xs text-muted ml-2">{all.length} games loaded</span>
      </div>
      <ul aria-busy={q.isPlaceholderData} className={`space-y-2 transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""}`}>
        {q.isError && <li className="text-sm text-bad">{(q.error as Error).message}</li>}
        {q.isLoading && [0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14" />)}
        {items.map((m) => <ExpandableMatchRow key={m.id} riotId={id} m={m} open={open === m.id} onToggle={() => setOpen(open === m.id ? null : m.id)} />)}
      </ul>
      <div ref={sentinel} className="h-10 grid place-items-center text-xs text-muted">
        {isFetchingNextPage ? "Loading more…" : hasNextPage ? "" : all.length ? "End of history" : q.isSuccess && !q.isPlaceholderData ? `No ${QUEUE_FILTERS.find((f) => f.key === queue)?.label ?? ""} games${mf.champion || mf.role ? " for this champion/role" : ""} in your match history.` : ""}</div>
      </>}
      </div>{wide && <ProfileSidebar id={id} queue={queue} />}</div>
    </>}
  </div>);
}
