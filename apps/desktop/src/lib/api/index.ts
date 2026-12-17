import { useEffect, useMemo, useRef, useState } from "react";
import { infiniteQueryOptions, keepPreviousData, queryOptions, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { ApexApi, LadderQueue, LadderTier, MatchFilter, QueueFilter, Role, StatsFilter } from "@apex/schema";
import { createHttpApi } from "./http";
import { useUi } from "../store";
import { normalizeSearch } from "../searchMatch";
import { fetchStoredPlayers } from "./storedPlayers";

/** Screens only ever use this. It always talks to the local backend (services/api). */
export const api: ApexApi = createHttpApi(() => useUi.getState().backendUrl);

/** Part of every query key, so results from a different backend address are never reused. */
export const useScope = () => useUi((s) => s.backendUrl);
const useFilter = () => useUi((s) => s.statsFilter);

/**
 * `placeholderData` for one champion or player: the old answer stays on screen while the role, queue or a filter changes, but never
 * that of another champion / player or of another backend (all are part of the key).
 */
export const keepSameId = (scope: string, id: string) => <T,>(previous: T | undefined, query?: { queryKey: readonly unknown[] }): T | undefined =>
  query?.queryKey[0] === scope && query.queryKey[2] === id ? previous : undefined;
/** The same for the lists that have no id (champion lists, patch changes, draft statistics): never one from another backend. */
export const keepSameScope = (scope: string) => <T,>(previous: T | undefined, query?: { queryKey: readonly unknown[] }): T | undefined =>
  query?.queryKey[0] === scope ? previous : undefined;

/** P.4d4: one definition for the hook and the prefetch (rank cards for Solo and Flex come from this one answer). The backend caches profiles for 5 min, so 60 s here is safe. */
const summonerQuery = (scope: string, id: string) => queryOptions({ queryKey: [scope, "summoner", id], queryFn: () => api.getSummoner(id), staleTime: 60_000 });
export const useSummoner = (id: string) => useQuery({ ...summonerQuery(useScope(), id), enabled: !!id });
/** The backend serves at most 20 games per page: always ask for the maximum (fewer round trips per scroll). */
export const MATCH_PAGE_SIZE = 20;
/** One definition of the profile's match history pages, shared by the list and the prefetch. */
export const matchPagesQuery = (scope: string, id: string, queue: QueueFilter, mf: MatchFilter) => infiniteQueryOptions({
  queryKey: [scope, "matchpages", id, queue, mf.champion ?? "", mf.role ?? ""], initialPageParam: 0, staleTime: 30_000,
  queryFn: ({ pageParam }) => api.getMatchPage(id, pageParam, MATCH_PAGE_SIZE, queue, mf),
  getNextPageParam: (last) => last.nextCursor ?? undefined,
});
/** Warms a profile before it is opened (hover on a name, a queue chip) or while it opens: rank cards, the first match page and the season table. Failures stay silent. */
export async function prefetchProfile(qc: QueryClient, scope: string, id: string, queue: QueueFilter = "all", mf: MatchFilter = {}): Promise<void> {
  if (!id) return;
  await Promise.all([qc.prefetchQuery(summonerQuery(scope, id)), qc.prefetchInfiniteQuery({ ...matchPagesQuery(scope, id, queue, mf), pages: 1 }), prefetchChampionStats(qc, scope, id)]);
}
export const useMatches = (id: string, limit = 10, queue: QueueFilter = "all", filter: MatchFilter = {}) => {
  const s = useScope();
  return useQuery({ queryKey: [s, "matches", id, limit, queue, filter.champion ?? "", filter.role ?? ""], queryFn: () => api.getRecentMatches(id, limit, queue, filter), enabled: !!id, placeholderData: keepSameId(s, id) });
};
/**
 * Like `useMatches`, but the data is filled in page by page: every page the API client reads is written into the cache at once, so the
 * profile sidebar shows the first 20 games while the rest still load. `isFilling` is true until the last page arrived.
 */
export const useMatchesFilling = (id: string, limit = 50, queue: QueueFilter = "all") => {
  const s = useScope(), qc = useQueryClient(), key = [s, "matches", id, limit, queue, "", ""];
  const q = useQuery({ queryKey: key, queryFn: () => api.getRecentMatches(id, limit, queue, {}, (soFar) => qc.setQueryData(key, soFar)), enabled: !!id, placeholderData: keepSameId(s, id) });
  return { ...q, isFilling: q.isFetching && !q.isPlaceholderData && !!q.data?.length };
};
/** P.4d3: the ranked season from the backend's stored games. One definition for the hook and the prefetch, so both share a cache entry. */
const championStatsQuery = (scope: string, id: string, queue: QueueFilter) =>
  queryOptions({ queryKey: [scope, "championStats", id, queue], queryFn: () => api.getChampionStats(id, undefined, queue), staleTime: 30_000 });
/** Asks again every 3 s while the backend is still syncing the season, so the table fills in; stops by itself when the sync is done. */
export const useChampionStats = (id: string, queue: QueueFilter = "all") => {
  const s = useScope();
  return useQuery({ ...championStatsQuery(s, id, queue), enabled: !!id, placeholderData: keepSameId(s, id), refetchInterval: (q) => (q.state.data?.sync?.running ? 3000 : false) });
};
/** Opening a profile starts the season sync and warms the Champions tab, so the tab is already filled when it is opened. */
export const prefetchChampionStats = (qc: QueryClient, scope: string, id: string): Promise<void> => qc.prefetchQuery(championStatsQuery(scope, id, "all"));
export const useOverview = (id: string, limit = 50, queue: QueueFilter = "all") => {
  const s = useScope();
  return useQuery({ queryKey: [s, "overview", id, limit, queue], queryFn: () => api.getOverview(id, limit, queue), enabled: !!id, placeholderData: keepSameId(s, id) });
};
export const useRadar = (id: string, queue: QueueFilter = "all", role?: Role) => {
  const s = useScope();
  return useQuery({ queryKey: [s, "radar", id, queue, role ?? "auto"], queryFn: () => api.getRadar(id, queue, role), enabled: !!id, placeholderData: keepSameId(s, id) });
};
/** Today's Master+ cut-offs for the platform; only asked for when `enabled` (a Master+ player), cached for 30 minutes (the backend caches an hour). */
export const useCutoffs = (platform: string | undefined, enabled = true) =>
  useQuery({ queryKey: [useScope(), "cutoffs", platform], queryFn: () => api.getCutoffs(platform!), enabled: !!platform && enabled, staleTime: 30 * 60_000 });
/** One page of the leaderboard (the backend caches the lists for 10 minutes). The old page stays on screen while the next one loads, so changing a filter does not flash. */
export const useLadder = (platform: string, queue: LadderQueue, tiers: readonly LadderTier[], offset = 0, limit = 50) =>
  useQuery({ queryKey: [useScope(), "ladder", platform, queue, tiers.join(","), offset, limit], queryFn: () => api.getLadder(platform, { queue, tiers, offset, limit }), staleTime: 5 * 60_000, placeholderData: keepPreviousData });
/** Name and top 3 champions of one leaderboard row; `enabled` lets the page ask only for rows that are on screen. No retry: the backend already answers a failed half as empty, and every retry would cost Riot calls. */
export const useLadderPlayer = (platform: string, puuid: string, enabled = true) =>
  useQuery({ queryKey: [useScope(), "ladderPlayer", platform, puuid], queryFn: () => api.getLadderPlayer(platform, puuid), enabled: enabled && !!puuid, retry: false, staleTime: 6 * 60 * 60_000 });
/** The backend caches the stats for 10 minutes, so asking again sooner mostly returns the same numbers. */
export const STATS_STALE_MS = 5 * 60_000;
// One definition per request, shared by the hooks and the hover prefetch, so both always use the same cache key.
const championsQuery = (scope: string, role: Role | undefined, f: StatsFilter) =>
  queryOptions({ queryKey: [scope, "champions", role ?? "all", f], queryFn: () => api.getChampions(role, f), staleTime: STATS_STALE_MS });
/** "No collected games" is a real answer, so it is shown at once instead of being asked a second time a second later. */
export const retryChampion = (failures: number, error: Error) => failures < 1 && !error.message.startsWith("No collected games");
const championQuery = (scope: string, id: string, role: Role | undefined, f: StatsFilter) =>
  queryOptions({ queryKey: [scope, "champion", id, role ?? "all", f], queryFn: () => api.getChampion(id, f, role), staleTime: STATS_STALE_MS, retry: retryChampion });
const buildQuery = (scope: string, id: string, role: Role | undefined, f: StatsFilter) =>
  queryOptions({ queryKey: [scope, "build", id, role ?? "any", f], queryFn: () => api.getChampionBuild(id, role, f), staleTime: STATS_STALE_MS });
const relationsQuery = (scope: string, id: string, role: Role | undefined, f: StatsFilter) =>
  queryOptions({ queryKey: [scope, "relations", id, role ?? "any", f], queryFn: () => api.getChampionRelations(id, role, f), staleTime: STATS_STALE_MS });

export const useChampions = (role?: Role) => useQuery(championsQuery(useScope(), role, useFilter()));
/**
 * The list for the Champions and Tier List pages (`isPlaceholderData` = still the previous one). `shownKey` names the role and filters
 * of the rows on screen, so the entry animation restarts when the new rows arrive and not already at the click.
 */
export function useChampionList(role?: Role) {
  const s = useScope(), f = useFilter(), wanted = JSON.stringify([role ?? "all", f]), shown = useRef(wanted);
  const { data, isError, error, isPlaceholderData } = useQuery({ ...championsQuery(s, role, f), placeholderData: keepSameScope(s) });
  if (!isPlaceholderData) shown.current = wanted;
  return { data, isError, error, isPlaceholderData, shownKey: shown.current };
}
export const useChampion = (id: string, role?: Role) => { const s = useScope(), f = useFilter(); return useQuery({ ...championQuery(s, id, role, f), placeholderData: keepSameId(s, id) }); };
/** `keep` is opt-in: the draft setup page writes the build into the League client, so it must never see the previous role's build. */
export const useChampionBuild = (id: string, role?: Role, keep = false) => { const s = useScope(), f = useFilter(); return useQuery({ ...buildQuery(s, id, role, f), placeholderData: keep ? keepSameId(s, id) : undefined }); };
export const useChampionRelations = (id: string, role?: Role) => { const s = useScope(), f = useFilter(); return useQuery({ ...relationsQuery(s, id, role, f), placeholderData: keepSameId(s, id) }); };
/** Patch comparisons ignore the patch filter, so it is left out of the key: changing it must not refetch. */
const useRegionRank = () => useUi((s) => s.statsFilter.platform + "|" + s.statsFilter.rank);
export const useChampionLengths = (id: string, role?: Role) => { const s = useScope(), f = useFilter(); return useQuery({ queryKey: [s, "lengths", id, role ?? "any", f], queryFn: () => api.getChampionLengths(id, role, f), staleTime: STATS_STALE_MS, placeholderData: keepSameId(s, id) }); };
export const useChampionPatches = (id: string, role?: Role) => { const s = useScope(), f = useUi((u) => u.statsFilter), k = useRegionRank(); return useQuery({ queryKey: [s, "patches", id, role ?? "any", k], queryFn: () => api.getChampionPatches(id, role, f), staleTime: STATS_STALE_MS, placeholderData: keepSameId(s, id) }); };
/**
 * Loads what the champion page shows first (summary, then build and counters of the main role) before the click. Fresh answers are not
 * asked for again. A failure stays silent: the page asks again itself and shows the error there.
 */
export async function prefetchChampion(qc: QueryClient, id: string): Promise<void> {
  const { backendUrl: s, statsFilter: f } = useUi.getState();
  try {
    const role = (await qc.fetchQuery(championQuery(s, id, undefined, f))).roles[0];
    await Promise.all([qc.prefetchQuery(championQuery(s, id, role, f)), qc.prefetchQuery(buildQuery(s, id, role, f)), qc.prefetchQuery(relationsQuery(s, id, role, f))]);
  } catch { /* see above */ }
}
export const usePatchTrends = (role: Role) => { const s = useScope(), f = useUi((u) => u.statsFilter), k = useRegionRank(); return useQuery({ queryKey: [s, "patchtrends", role, k], queryFn: () => api.getPatchTrends(role, f), staleTime: STATS_STALE_MS, placeholderData: keepSameScope(s) }); };
const NO_FILTER = { platform: "all", patch: "all", rank: "all" };
/** The filter menus' counts. `scoped` (default) follows the active filters; false = everything collected (Settings coverage). Keeps the old counts while new ones load, so the menus do not flicker. */
export const useFilterOptions = (scoped = true) => { const active = useFilter(), f = scoped ? active : NO_FILTER; return useQuery({ queryKey: [useScope(), "filters", f], queryFn: () => api.getFilterOptions(f), staleTime: 10_000, placeholderData: keepPreviousData }); };
export const useMastery = (id: string) => useQuery({ queryKey: [useScope(), "mastery", id], queryFn: () => api.getMastery(id), enabled: !!id });
export const useRankHistory = (id: string) => useQuery({ queryKey: [useScope(), "lphistory", id], queryFn: () => api.getRankHistory(id), enabled: !!id });
export const usePool = (id: string, games = 20) => useQuery({ queryKey: [useScope(), "pool", id, games], queryFn: () => api.getChampionPool(id, games), enabled: !!id });
const draftQuery = (scope: string, f: StatsFilter) => queryOptions({ queryKey: [scope, "draftstats", f], queryFn: () => api.getDraftStats(f), staleTime: STATS_STALE_MS });
export const useDraftStats = () => { const s = useScope(), f = useFilter(); return useQuery({ ...draftQuery(s, f), placeholderData: keepSameScope(s) }); };
/** Asked for when the app starts, so the first visit to Champions or Draft does not wait. Failures stay silent: the screens ask again. */
export async function prefetchStartup(qc: QueryClient): Promise<void> {
  const { backendUrl: s, statsFilter: f } = useUi.getState();
  await Promise.all([qc.prefetchQuery(championsQuery(s, undefined, f)), qc.prefetchQuery(draftQuery(s, f))]);
}
/** Refreshes every 30 s while a game is running (the backend caches for 45 s, so this is cheap). retry is off so "not found" shows at once. */
export const useLiveGame = (id: string) => useQuery({ queryKey: [useScope(), "live", id], queryFn: () => api.getLiveGame(id), enabled: !!id, retry: false, staleTime: 15_000,
  refetchInterval: (q) => (q.state.data?.inGame ? 30_000 : false) });
/** Role history of the live players: slow (many Riot calls), so it only runs once the game is known, never retries, and the screen works without it. */
export const useLiveRoleHistory = (id: string, enabled: boolean) => useQuery({ queryKey: [useScope(), "liveRoles", id], queryFn: () => api.getLiveRoleHistory(id), enabled: !!id && enabled, retry: false, staleTime: 5 * 60_000 });
export const useRecap = (id: string, matchId?: string) => useQuery({ queryKey: [useScope(), "recap", id, matchId ?? "latest"], queryFn: () => api.getRecap(id, matchId), enabled: !!id, retry: false, staleTime: 60_000 });

/**
 * Players the local backend already stored, matching the palette text (debounced 200 ms, only for 2+ meaningful characters).
 * The backend never calls Riot for this; if it is offline the list is simply empty. Always returns Riot IDs (strings).
 */
const NONE: string[] = [];
export function useStoredPlayers(text: string, enabled = true): string[] {
  const base = useScope(), [debounced, setDebounced] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebounced(text.trim()), 200); return () => clearTimeout(t); }, [text]);
  // `live` follows the text at once (an emptied box clears the list immediately); the request itself waits for the debounce. While the
  // debounce is pending the previous answer stays, and the palette filters it again against the current text.
  const q = debounced, live = enabled && normalizeSearch(text).length >= 2, on = live && normalizeSearch(q).length >= 2;
  const { data } = useQuery({
    queryKey: [base, "stored-players", q], enabled: on, retry: false, staleTime: 30_000, placeholderData: keepPreviousData,
    queryFn: ({ signal }) => fetchStoredPlayers(base, q, signal),
  });
  // Memoised: the palette recomputes its rows (and scrolls the highlighted one into view) whenever this array changes.
  return useMemo(() => (live && data ? data.map((p) => p.riotId) : NONE), [live, data]);
}
