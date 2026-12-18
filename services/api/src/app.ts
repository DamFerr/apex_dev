import { timingSafeEqual } from "node:crypto";
import cors from "@fastify/cors";
import Fastify from "fastify";
import type { LadderPage, LadderPlayer, LadderQueue, LadderRow, MasteryEntry, LiveRoleHistory, ChampionLengths, ChampionPatches, PatchPoint, PatchTrends, PatchTrendRow, ChampionBuild, ChampionDetail, ChampionRelations, RelationLine, ChampionList, FilterOptions, LiveResult, PostGameRecap, ApexCutoffs, PoolEntry, ChampionSummary, MatchPage, RankHistory, Role, StatLine, Summoner } from "@apex/schema";
import type { Cache } from "./db";
import type { DD } from "./ddragon";
import type { Collector } from "./collector";
import type { Store } from "./store";
import { ClientLimiter } from "./clientLimit";
import { toOverview } from "./overview";
import { gamesToChampionStats, toChampionStats } from "./championStats";
import { pickReference, referenceFromSums, toPlayerRadar } from "./radar";
import { slowHandlerLine } from "./slowLog";
import { directRead, type Read } from "./reads";
import { HISTORY_GAMES, roleCounts } from "./liveRoleHistory";
import { toLiveGame, toRecap, toMastery, toMatchDetail, toMatchSummary, toSummoner, perGame, roleOf, type PerGame } from "./mapping";
import { apexCutoffs } from "./cutoffs";
import { RIOT_QUEUE, buildLadder, pageLadder, parseTiers } from "./ladder";
import { HttpError, PLATFORM_IDS, livePlatform, regionOf, type LeagueEntry, type RiotActiveGame, type RiotApi, type RiotMatch } from "./riot";
import { TIERS } from "./collector";
import { computeBuild, isFinished, itemWpas } from "./build";
import { buildBlocks } from "./buildView";
import { canonicalChampionId } from "./champions";
import { latestPatches } from "./latestPatches";
import { ACCOUNT_PREFIX, searchStoredPlayers, type StoredPlayer } from "./players";
import type { Filter } from "./store";
import { isQueueFilter, matchesQueueFilter, riotQueueOf, type MatchSummary, type PlayerChampionStats, type PlayerOverview, type PlayerRadar, type QueueFilter } from "@apex/schema";
import { poolGames } from "./poolWindow";
import { makeHistorySync, pageStoredGames, SEASON, STORE_CURSOR, storedHistoryCurrent, syncPlayerHistory, type SyncProgress } from "./playerHistory";

export interface Deps { riot: RiotApi; cache: Cache; dd: () => Promise<DD>; store: Store; /** M.7: where the heavy read queries run (the server passes worker threads; default: this thread, as the tests do). */ read?: Read; collector: Collector; defaultPlatform: string; hasKey?: boolean; now?: () => number; accessToken?: string; adminToken?: string; clientRatePerMin?: number; trustProxy?: boolean; slowLogMs?: number; /** O.2: the newest patch needs this many games for "latest" to mean it alone (0 = never widen; the server passes LATEST_MIN_GAMES). */ latestMinGames?: number; log?: (line: string) => void }
const ROLE_IDS = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"] as const;
const MIN = 60_000, DAY = 24 * 60 * MIN;
/** `?fresh=1` may skip the 5 minute profile cache, but never more often than every 30 s per player: a client cannot turn it into a Riot-call machine (S.5b). */
const FRESH_MIN = 30_000;
/** Raw match ids read per page and at most per request when the queue filter cannot be done by Riot (Arena). */
const QUEUE_SCAN_PAGE = 20, QUEUE_SCAN_MAX = 40, OVERVIEW_MAX_GAMES = 50, OVERVIEW_SCAN_MAX = 100;

export async function buildApp(deps: Deps) {
  const { riot, cache, store, collector } = deps,
    dd = async () => { try { return await deps.dd(); } catch { throw new HttpError(502, "Could not load game data from Riot's Data Dragon (offline?)"); } }, now = deps.now ?? (() => Date.now());
  // M.7: every heavy query goes through `read`, never `store` directly, so the server can run it on a worker thread.
  const read: Read = deps.read ?? directRead(deps.store);
  const app = Fastify({ logger: false, trustProxy: deps.trustProxy ?? false });
  // Only the app itself (browser dev server or the Tauri window) may call this service.
  await app.register(cors, { origin: [/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/, /^(https?|tauri):\/\/tauri\.localhost$/, "tauri://localhost"] });
  // Per-client limit (S.5a, off when clientRatePerMin is 0/unset): one Riot key serves everybody, so one client may not flood it. Runs BEFORE the token check,
  // so wrong-token guessing is limited too. /health and CORS preflights are never counted. The client is the IP address (behind Caddy: TRUST_PROXY=1).
  if (deps.clientRatePerMin && deps.clientRatePerMin > 0) {
    const limiter = new ClientLimiter(deps.clientRatePerMin, 60_000, now);
    app.addHook("onRequest", async (req, reply) => {
      if (req.method === "OPTIONS" || req.url === "/health" || req.url.startsWith("/health?")) return;
      const r = limiter.take(req.ip);
      if (!r.ok) { reply.header("Retry-After", String(r.retryAfterSec)); throw new HttpError(429, `Too many requests. Try again in ${r.retryAfterSec} s.`); }
    });
  }
  // Optional access token (for a backend on a server): without it nobody could be kept from spending your Riot rate limit or stopping the collector.
  // /health stays open (it only says "running" and whether a key exists); CORS preflights (OPTIONS) are answered before this check.
  if (deps.accessToken) {
    const want = Buffer.from(`Bearer ${deps.accessToken}`);
    app.addHook("onRequest", async (req) => {
      if (req.method === "OPTIONS" || req.url === "/health" || req.url.startsWith("/health?")) return;
      const got = Buffer.from(String(req.headers.authorization ?? ""));
      if (got.length !== want.length || !timingSafeEqual(got, want)) throw new HttpError(401, "Missing or wrong access token");
    });
  }

  /**
   * Cached lookup. Identical requests that arrive while one is still running share ONE call (S.5b single-flight): ten users opening the same
   * ladder page, or the ten rank lookups of one live game asked twice, cost Riot one request, not ten. Callers get their own parsed copy.
   */
  const inflight = new Map<string, Promise<string>>();
  /** `staleMs` (U.3b2): an expired copy younger than that is answered at once while ONE background run refreshes it (only the stats scans use it; Riot answers stay strict). */
  async function cached<T>(key: string, ttl: number, fn: () => Promise<T>, staleMs = 0): Promise<T> {
    const hit = cache.get(key);
    if (hit && now() - hit.at < ttl) return JSON.parse(hit.value) as T;
    let run = inflight.get(key);
    if (!run) {
      run = (async () => { const json = JSON.stringify(await fn()); cache.set(key, json, now()); return json; })().finally(() => inflight.delete(key));
      inflight.set(key, run);
    }
    if (hit && now() - hit.at < staleMs) { run.catch(() => undefined); return JSON.parse(hit.value) as T; }
    return JSON.parse(await run) as T;
  }
  /** U.3b2: how long an expired scan answer may still be served while it refreshes: six times its TTL (10 min to 1 h, 6 h to 36 h), at most 7 days. */
  const staleOf = (ttl: number) => Math.min(ttl * 6, 7 * 24 * 60 * 60_000);
  /**
   * Cache for the endpoints that scan the whole participants table (patch history and patch trends). 10 minutes, like /v1/draft/data (the
   * collector adds games all the time, so a number is at most 10 minutes old). The key carries the kept patches, so a new patch (or the
   * removal of the oldest one) never serves an answer built for the old window.
   */
  const cachedScan = <T,>(key: string, fn: () => Promise<T>, ttl = 10 * MIN) => cached<T>(`${key}|${store.recentPatches().join(",")}`, ttl, fn, staleOf(ttl));
  /** M.4: the same 10 minutes for the two synchronous reference averages (profile radar, recap), which each scan every game row. In memory only. */
  const memo = new Map<string, { at: number; value: unknown }>();
  /**
   * U.3b1: the scan answers also live in the `kv` table (key `memo:...`), because the in-memory copy died with every restart or redeploy and the
   * 6 h reference scans then ran cold (40 to 60 s on the 3.7 GB file). Maps (the patch totals) are stored as `{ $map: [[k, v], ...] }`.
   */
  const toJson = (v: unknown): string => JSON.stringify(v, (_k, x) => (x instanceof Map ? { $map: [...x] } : x));
  const fromJson = <T,>(s: string): T => JSON.parse(s, (_k, x) => (x && typeof x === "object" && Array.isArray((x as { $map?: unknown }).$map) ? new Map((x as { $map: [unknown, unknown][] }).$map) : x)) as T;
  const refreshing = new Set<string>();
  const memoScan = <T,>(key: string, fn: () => Promise<T>, ttl = 10 * MIN): Promise<T> => {
    const k = `${key}|${store.recentPatches().join(",")}`, t = now(), staleMs = staleOf(ttl), hit = memo.get(k);
    if (hit && t - hit.at < ttl) return hit.value as Promise<T>;
    let old = hit && t - hit.at < staleMs ? hit : undefined;   // expired, but still good enough to answer while a refresh runs (U.3b2)
    const saved = cache.get(`memo:${k}`);
    if (saved && (!old || saved.at > old.at) && t - saved.at < staleMs) {
      try { const e = { at: saved.at, value: Promise.resolve(fromJson<T>(saved.value)) as Promise<unknown> }; if (t - saved.at < ttl) { memo.set(k, e); return e.value as Promise<T>; } old = e; } catch { /* unreadable copy: scan again */ }
    }
    const start = () => { const value = fn(); value.then((v) => { try { cache.set(`memo:${k}`, toJson(v), now()); } catch { /* the copy is only a shortcut */ } }, () => undefined); return value; };
    if (old) {
      if (!refreshing.has(k)) { refreshing.add(k); start().then((v) => { memo.set(k, { at: now(), value: Promise.resolve(v) }); }, () => undefined).finally(() => refreshing.delete(k)); }
      return old.value as Promise<T>;
    }
    const value = start(); memo.set(k, { at: now(), value });   // the promise is kept, so requests arriving meanwhile share it
    value.catch(() => memo.delete(k));
    return value;
  };
  /** M.3b: radar and recap reference averages move very slowly but each scan blocks the whole server for seconds, so they live 6 hours (not 10 minutes). */
  const REFERENCE_TTL = 6 * 60 * MIN;
  /** M.3d: every radar reference (all roles and rank brackets) from ONE scan of the games, kept 6 hours; `/v1/radar-reference` lets the server warm it. */
  const radarTable = () => memoScan("radartable", () => read("radarTable"), REFERENCE_TTL);
  app.get("/v1/radar-reference", async () => ({ pairs: (await radarTable()).length }));
  const REGIONS = ["europe", "americas", "asia", "sea"];
  function parseRiotId(raw: string): [string, string] {
    const i = raw.lastIndexOf("#");
    if (i < 1 || i === raw.length - 1) throw new HttpError(400, "Riot ID must look like Name#TAG");
    return [raw.slice(0, i), raw.slice(i + 1)];
  }
  /** Resolves a Riot ID to a puuid. Riot IDs are global, so no region is needed (cached for a day). */
  async function identity(raw: string) {
    const [name, tag] = parseRiotId(raw), id = `${name.toLowerCase()}#${tag.toLowerCase()}`;
    // S.5b: a Riot ID that does not exist is remembered for 5 minutes, so a typo (or a script) cannot make Riot answer the same 404 again and again. The prefix is not "acct:", so player search ignores it.
    const miss = cache.get(`acctmiss:${id}`);
    if (miss && now() - miss.at < 5 * MIN) throw new HttpError(404, miss.value);
    try { return await cached(`acct:${id}`, DAY, () => riot.account(name, tag, regionOf(deps.defaultPlatform))); }
    catch (e) { if (e instanceof HttpError && e.status === 404) cache.set(`acctmiss:${id}`, e.message, now()); throw e; }
  }
  /**
   * Finds which region a player plays on, so searches need no region. Match ids start with the platform ("EUW1_..."), so
   * asking each regional cluster for one recent match is enough (1 to 4 requests). Players without recent matches fall back
   * to asking each platform for their summoner. Cached for a week.
   */
  async function homePlatform(puuid: string): Promise<string> {
    return cached(`home:${puuid}`, 7 * DAY, async () => {
      const first = regionOf(deps.defaultPlatform);
      for (const region of [first, ...REGIONS.filter((r) => r !== first)]) {
        const [id] = await riot.matchIds(puuid, region, 0, 1);
        const platform = id?.split("_")[0]?.toLowerCase();
        if (platform && PLATFORM_IDS.includes(platform)) return platform;
      }
      for (const platform of [deps.defaultPlatform, ...PLATFORM_IDS.filter((p) => p !== deps.defaultPlatform)]) {
        try { await riot.summoner(puuid, platform); return platform; } catch (e) { if (!(e instanceof HttpError && e.status === 404)) throw e; }
      }
      throw new HttpError(404, "Could not find this player in any region");
    });
  }
  const matchOf = (id: string, region: string, onRiot?: (ms: number) => void) => cached<RiotMatch>(`match:${id}`, Infinity, async () => { const t = performance.now(); try { return await riot.match(id, region); } finally { onRiot?.(performance.now() - t); } }); // matches never change; onRiot (U.3) tells a route which matches had to come from Riot
  /**
   * P.4d1: stored per-player history. U.4b: the profile someone is looking at syncs at NORMAL priority (they are waiting) and holds the collector back until it
   * is done; a background sync (`low`, U.4c) keeps the low share and does not pause anything.
   */
  const history = makeHistorySync((puuid, onProgress, low) => {
    const release = low ? () => {} : collector.hold();
    return syncPlayerHistory(puuid, {
      ids: async (start, count, sinceSec) => riot.matchIds(puuid, regionOf(await homePlatform(puuid)), start, count, undefined, low, sinceSec),
      load: async (id) => cached<RiotMatch>(`match:${id}`, Infinity, async () => riot.match(id, regionOf(await homePlatform(puuid)), low)),
      newest: () => store.newestPlayerGame(puuid), save: (rows) => { store.savePlayerGames(rows); }, seasonStartSec: SEASON.startSec,
      complete: () => store.playerSyncComplete(puuid), setComplete: (flag) => store.setPlayerSyncComplete(puuid, flag), stored: () => new Set(store.playerGames(puuid, SEASON.startSec * 1000).map((r) => r.matchId)),
    }, onProgress).finally(release);
  });

  // M.5: log every handler that ran longer than 2 s (preHandler to send = the handler's own time, without the wait in the queue), so a freeze names its cause.
  const slowLog = deps.log ?? ((line: string) => console.warn(line)), handlerStart = new WeakMap<object, number>(), extraTiming = new WeakMap<object, string[]>();
  app.addHook("preHandler", async (req) => { handlerStart.set(req, performance.now()); });
  // U.3: every answer carries `Server-Timing: handler;dur=<ms>` (the same handler time), so DevTools / `curl -i` show what each route costs on the real server (docs/PERF.md).
  app.addHook("onSend", async (req, reply, payload) => {
    const t = handlerStart.get(req), ms = t === undefined ? undefined : performance.now() - t;
    if (ms !== undefined) reply.header("Server-Timing", [`handler;dur=${ms.toFixed(1)}`, ...(extraTiming.get(req) ?? [])].join(", "));   // extra parts: where a route spent it (U.3, /matches)
    const line = ms === undefined ? undefined : slowHandlerLine(req.method, req.url, ms, deps.slowLogMs); if (line) slowLog(line); return payload;
  });
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) return reply.code(err.status).send({ error: err.message });
    console.error("Unexpected error:", err instanceof Error ? err.message : err);
    return reply.code(500).send({ error: "Unexpected server error" });
  });

  // Old links and clients may still use Riot's spelling of a champion id ("FiddleSticks"): every /v1/champions/:id route sees the Data Dragon one.
  app.addHook("preHandler", async (req) => { const p = req.params as { id?: string } | undefined; if (p?.id && req.url.startsWith("/v1/champions/")) p.id = canonicalChampionId(p.id); });

  app.get("/health", async () => ({ ok: true, hasKey: deps.hasKey ?? true }));

  /** Profile (level + Ranked Solo rank), cached 5 minutes. Every fresh lookup also records a rank snapshot for the LP history. */
  const profileOf = (acct: { puuid: string; gameName: string; tagLine: string }, platform: string, fresh = false) => cached<Summoner>(`profile2:${platform}:${acct.puuid}`, fresh ? FRESH_MIN : 5 * MIN, async () => {
    const [s, entries] = await Promise.all([riot.summoner(acct.puuid, platform), riot.league(acct.puuid, platform)]);
    const out = { ...toSummoner(`${acct.gameName}#${acct.tagLine}`, s.summonerLevel, entries, s.profileIconId), platform };
    if (out.rank) store.saveRankSnapshot(acct.puuid, out.rank, now());
    return out;
  });
  /** Players this backend has already looked up, filtered by name (`?q=`, at least 2 characters). Local data only, no Riot call: it feeds the app's search palette. */
  app.get<{ Querystring: { q?: string; limit?: string } }>("/v1/players", async (req): Promise<StoredPlayer[]> => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 8, 1), 20);
    return searchStoredPlayers(cache.scan(ACCOUNT_PREFIX, 500), req.query.q ?? "", limit);
  });
  app.get<{ Params: { riotId: string } }>("/v1/players/:riotId", async (req) => {
    const acct = await identity(req.params.riotId), platform = await homePlatform(acct.puuid);
    return profileOf(acct, platform);
  });
  /**
   * P.4d1: starts (or continues) the background sync of this player's stored season history and says where it stands: `stored` games since the season start,
   * `sync` progress. Cheap to call again; the profile's tabs ask it, and read the stored rows once there are some. Riot being down shows up as `sync.error`.
   */
  app.get<{ Params: { riotId: string } }>("/v1/players/:riotId/history", async (req): Promise<{ season: number; stored: number; sync: SyncProgress }> => {
    const acct = await identity(req.params.riotId);
    history.start(acct.puuid);
    return { season: SEASON.year, stored: (await read("playerGames", acct.puuid, SEASON.startSec * 1000)).length, sync: history.status(acct.puuid) };
  });
  /** LP history: the rank snapshots Apex has recorded. Opening it also takes a fresh snapshot (`?fresh=1` even when the profile was looked up minutes ago), but Riot being down must not hide what is already stored. */
  app.get<{ Params: { riotId: string }; Querystring: { fresh?: string } }>("/v1/players/:riotId/lp-history", async (req): Promise<RankHistory> => {
    const acct = await identity(req.params.riotId), platform = await homePlatform(acct.puuid);
    await profileOf(acct, platform, req.query.fresh === "1").catch(() => undefined); // fresh=1: skip the 5 minute profile cache (used right after a game ends)
    return { snapshots: store.rankHistory(acct.puuid).map((r) => ({ at: new Date(r.at).toISOString(), rank: { tier: r.tier as never, division: r.division as never, lp: r.lp, wins: r.wins, losses: r.losses } })) };
  });

  /**
   * Match history, optionally for one queue group (`?queue=solo|flex|normal|blind|aram|arena|other`, default all).
   * Groups with one queue id are filtered by Riot (exact paging). Arena has no single id, so ids are read unfiltered and each match is checked
   * after it is loaded (matches are cached forever): at most `QUEUE_SCAN_MAX` ids per request, so a rarely played mode returns a short page with a
   * cursor to continue instead of hammering Riot. `nextCursor` always counts RAW ids, so "load more" works the same for every filter.
   * Optional `?champion=<id>` and `?role=TOP|JUNGLE|MID|ADC|SUPPORT` keep only games of that champion / role. Riot cannot filter by them, so they
   * use the same bounded scan (a single-queue filter is still sent to Riot, so only the matching queue's ids are read).
   */
  app.get<{ Params: { riotId: string }; Querystring: { cursor?: string; limit?: string; queue?: string; champion?: string; role?: string } }>("/v1/players/:riotId/matches", async (req): Promise<MatchPage> => {
    const filter = req.query.queue ?? "all"; if (!isQueueFilter(filter)) throw new HttpError(400, "Unknown queue filter");
    const { champion, role } = req.query;
    if (role !== undefined && !(ROLE_IDS as readonly string[]).includes(role)) throw new HttpError(400, "Unknown role");
    const acct = await identity(req.params.riotId), region = regionOf(await homePlatform(acct.puuid));
    const cursor = Math.max(0, Number(req.query.cursor ?? 0) || 0), limit = Math.min(20, Math.max(1, Number(req.query.limit ?? 10) || 10));
    let riotMs = 0, riotN = 0;   // U.3: matches of this request that had to come from Riot (the rest were read from the cache table)
    const riotQueue = riotQueueOf(filter), summaries = async (ids: string[]) => (await Promise.all(ids.map(async (id) => { const m = await matchOf(id, region, (ms) => { riotN++; riotMs = Math.max(riotMs, ms); }); return { m, s: toMatchSummary(m, acct.puuid) }; })));
    // P.4d5: season games come from the stored rows (exact paging for every filter, no scan, no Riot id calls). Used when the store is current (see storedHistoryCurrent), and
    // always for the later pages of a scroll that started there. Otherwise the old Riot path below runs (the sync is started by the champions / history routes, which the profile calls on open).
    const tRead = performance.now(), stored = await read("playerGames", acct.puuid, SEASON.startSec * 1000), inStore = cursor >= STORE_CURSOR, readMs = performance.now() - tRead;
    const newestRiotId = inStore ? undefined : await cached<string[]>(`ids:${acct.puuid}:all:0:1`, 2 * MIN, () => riot.matchIds(acct.puuid, region, 0, 1, undefined)).then((ids) => ids[0], () => undefined);
    if (inStore || storedHistoryCurrent(stored, newestRiotId, history.status(acct.puuid).running, store.playerSyncComplete(acct.puuid))) {
      const pg = pageStoredGames(stored, { queue: filter, champion, role }, inStore ? cursor - STORE_CURSOR : 0, limit);
      const tSum = performance.now(), items = (await summaries(pg.ids)).filter((x) => x.s).map((x) => x.s as MatchSummary);
      extraTiming.set(req, [`rows;dur=${readMs.toFixed(1)}`, `summaries;dur=${(performance.now() - tSum).toFixed(1)}`, `riot;dur=${riotMs.toFixed(1)};desc="${riotN} fetched"`]);   // rows = stored-row read, summaries = cache table + Riot, riot = slowest Riot fetch
      return { items, nextCursor: pg.nextCursor };
    }
    const byGame = !!champion || !!role;   // champion / role are checked on each loaded match, so they need the scan below
    if (!byGame && (filter === "all" || riotQueue !== undefined)) {
      const ids = await cached<string[]>(`ids:${acct.puuid}:${filter}:${cursor}:${limit}`, 2 * MIN, () => riot.matchIds(acct.puuid, region, cursor, limit, riotQueue));
      const items = (await summaries(ids)).filter((x) => x.s && (filter !== "all" || matchesQueueFilter("all", x.m.info.queueId))).map((x) => x.s as MatchSummary);   // allow-list: games outside the named queues are never shown
      return { items, nextCursor: ids.length === limit ? cursor + limit : null };
    }
    const items: MatchSummary[] = []; let at = cursor, more = true;
    while (more && items.length < limit && at - cursor < QUEUE_SCAN_MAX) {
      const from = at, ids = await cached<string[]>(`ids:${acct.puuid}:${riotQueue ?? "all"}:${from}:${QUEUE_SCAN_PAGE}`, 2 * MIN, () => riot.matchIds(acct.puuid, region, from, QUEUE_SCAN_PAGE, riotQueue));
      for (const { m, s } of await summaries(ids)) if (s && matchesQueueFilter(filter, m.info.queueId) && (!champion || s.champion === champion) && (!role || s.role === role)) items.push(s);
      at += ids.length; more = ids.length === QUEUE_SCAN_PAGE;
    }
    return { items, nextCursor: more ? at : null };
  });

  /**
   * Profile overview over the player's latest games of one queue group (`?queue=`, default all; `?limit=` up to 50): teammates seen in 2+ games. Uses the same id pages and cached matches as the match history, so the window matches the sidebar; at most `OVERVIEW_SCAN_MAX` ids are read.
   */
  /** The player's latest cached matches of one queue group, newest first (the window the overview and the radar share); reads at most `OVERVIEW_SCAN_MAX` ids, and only loads the matches still needed. */
  const latestGames = async (puuid: string, region: string, filter: QueueFilter, limit: number): Promise<RiotMatch[]> => {
    const riotQueue = riotQueueOf(filter), games: RiotMatch[] = [];
    let at = 0, more = true;
    while (more && games.length < limit && at < OVERVIEW_SCAN_MAX) {
      const from = at, ids = await cached<string[]>(`ids:${puuid}:${riotQueue ?? "all"}:${from}:${QUEUE_SCAN_PAGE}`, 2 * MIN, () => riot.matchIds(puuid, region, from, QUEUE_SCAN_PAGE, riotQueue));
      const take = ids.slice(0, limit - games.length);   // only the matches still needed are loaded
      for (const m of await Promise.all(take.map((id) => matchOf(id, region)))) if (matchesQueueFilter(filter, m.info.queueId)) games.push(m);
      at += take.length; more = ids.length === QUEUE_SCAN_PAGE;
    }
    return games;
  };
  const gameLimit = (raw?: string) => Math.min(OVERVIEW_MAX_GAMES, Math.max(1, Number(raw ?? OVERVIEW_MAX_GAMES) || OVERVIEW_MAX_GAMES));

  /**
   * Profile overview over the player's latest games of one queue group (`?queue=`, default all; `?limit=` up to 50): teammates seen in 2+ games. Uses the same id pages and cached matches as the match history, so the window matches the sidebar; at most `OVERVIEW_SCAN_MAX` ids are read.
   */
  app.get<{ Params: { riotId: string }; Querystring: { queue?: string; limit?: string } }>("/v1/players/:riotId/overview", async (req): Promise<PlayerOverview> => {
    const filter = req.query.queue ?? "all"; if (!isQueueFilter(filter)) throw new HttpError(400, "Unknown queue filter");
    const acct = await identity(req.params.riotId), region = regionOf(await homePlatform(acct.puuid));
    return toOverview(await latestGames(acct.puuid, region, filter, gameLimit(req.query.limit)), acct.puuid);
  });

  /**
   * Per-champion table of one queue group (`?queue=`, default all). Without `?limit=` it is the whole ranked season (P.4d2) from the stored games: it starts the
   * background sync, answers at once from what is stored and says in `sync` how far the rest is (the app asks again while `sync.running`). With `?limit=` (up to 100)
   * it is the old table over the latest games of that queue from Riot, kept for older clients.
   */
  app.get<{ Params: { riotId: string }; Querystring: { queue?: string; limit?: string } }>("/v1/players/:riotId/champions", async (req): Promise<PlayerChampionStats> => {
    const filter = req.query.queue ?? "all"; if (!isQueueFilter(filter)) throw new HttpError(400, "Unknown queue filter");
    const acct = await identity(req.params.riotId);
    if (req.query.limit === undefined) {
      history.start(acct.puuid);
      const since = SEASON.startSec * 1000;
      const [all, goldDiffs] = await Promise.all([read("playerGames", acct.puuid, since), read("playerGoldDiffs", acct.puuid, since)]);   // gold diff @15: only games with a stored timeline
      const rows = all.filter((r) => matchesQueueFilter(filter, r.queue));
      return { ...gamesToChampionStats(rows, goldDiffs), season: SEASON.year, stored: rows.length, sync: history.status(acct.puuid) };
    }
    const region = regionOf(await homePlatform(acct.puuid));
    const limit = Math.min(OVERVIEW_SCAN_MAX, Math.max(1, Number(req.query.limit) || OVERVIEW_MAX_GAMES));
    return toChampionStats(await latestGames(acct.puuid, region, filter, limit), acct.puuid);
  });

  /**
   * Skill radar (R.2): the player's latest games (`?queue=`, default all, up to 50) in ONE role (`?role=`, default the most played) against the average of collected
   * Ranked Solo games of that role: the player's rank tier when there are 30+ such games, else all ranks. Vision has no reference yet and is skipped.
   */
  app.get<{ Params: { riotId: string }; Querystring: { queue?: string; role?: string } }>("/v1/players/:riotId/radar", async (req): Promise<PlayerRadar> => {
    const filter = req.query.queue ?? "all"; if (!isQueueFilter(filter)) throw new HttpError(400, "Unknown queue filter");
    if (req.query.role && !roleOfQuery(req.query.role)) throw new HttpError(400, "Unknown role (TOP, JUNGLE, MID, ADC or SUPPORT)");
    const acct = await identity(req.params.riotId), platform = await homePlatform(acct.puuid), games = await latestGames(acct.puuid, regionOf(platform), filter, OVERVIEW_MAX_GAMES);
    const tier = (await cached(`league:${platform}:${acct.puuid}`, 10 * MIN, () => riot.league(acct.puuid, platform)).catch(() => [])).find((e) => e.queueType === "RANKED_SOLO_5x5")?.tier, table = await radarTable();
    return toPlayerRadar(games, acct.puuid, roleOfQuery(req.query.role), (role) => pickReference(role, tier, (bracket) => referenceFromSums(table, role, bracket)));
  });

  app.get<{ Params: { id: string }; Querystring: { riotId?: string } }>("/v1/matches/:id", async (req) => {
    const prefix = req.params.id.split("_")[0]?.toLowerCase() ?? "";
    if (!PLATFORM_IDS.includes(prefix)) throw new HttpError(400, "Unknown match id");
    const match = await matchOf(req.params.id, regionOf(prefix));
    const puuid = req.query.riotId ? (await identity(req.query.riotId)).puuid : undefined;
    return toMatchDetail(match, puuid);
  });

  app.get<{ Params: { riotId: string } }>("/v1/players/:riotId/mastery", async (req) => {
    const acct = await identity(req.params.riotId), platform = await homePlatform(acct.puuid);
    const list = await cached(`mastery:${platform}:${acct.puuid}`, 10 * MIN, () => riot.mastery(acct.puuid, platform, 8));
    return toMastery(list, (await dd()).champs);
  });

  // ---- Champion statistics, computed from the games the collector has stored ----
  const ROLES = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];
  /**
   * patch: latest (default) | all | 26.22. "all" means the last 5 patches, the only ones Apex keeps. region: all | euw1 ... rank: all | EMERALD.
   * A rank always means that tier AND ABOVE ("EMERALD+" is accepted too). `label` is what the response reports as its patch ("all" or one patch).
   */
  /** O.2: games of one patch (all regions and ranks), kept 5 minutes so resolving "latest" costs no query per request. */
  const patchGameMemo = new Map<string, { n: number; at: number }>();
  const patchGames = (patch: string): number => {
    const hit = patchGameMemo.get(patch);
    if (hit && now() - hit.at < 5 * MIN) return hit.n;
    const n = store.matchCount({ patches: [patch] });
    patchGameMemo.set(patch, { n, at: now() });
    return n;
  };
  function filterOf(q: { patch?: string; region?: string; rank?: string }): Filter & { label: string } {
    const recent = store.recentPatches();
    const isLatest = !q.patch || q.patch === "latest", wide = isLatest ? latestPatches(recent, patchGames, deps.latestMinGames ?? 0) : undefined; // O.2: a thin newest patch widens "latest" to 2 patches
    const patches = q.patch === "all" ? recent : !isLatest ? [q.patch!] : wide!.patches;
    const label = q.patch === "all" ? "all" : !isLatest ? q.patch! : wide!.patches.join("+") || "all";
    const platform = q.region && q.region !== "all" ? q.region.toLowerCase() : undefined;
    let brackets: string[] | undefined;
    if (q.rank && q.rank !== "all") {
      const tier = q.rank.replace("+", "").toUpperCase(), i = TIERS.indexOf(tier);
      if (i < 0) throw new HttpError(400, `Unknown rank "${q.rank}"`);
      brackets = TIERS.slice(i); // Emerald means Emerald IV and everything above it
    }
    return { patches, platform, brackets, label };
  }
  const roleOfQuery = (r?: string) => (r && ROLES.includes(r) ? (r as Role) : undefined);

  /** A role counts for a champion when it holds at least 10% of the champion's games (and 2 games). */
  const isRealRole = (roleGames: number, champGames: number) => roleGames >= Math.max(2, champGames * 0.1);

  /** M.1: the one heavy part (every game row grouped by champion and role, the bans, the match count), cached 10 minutes with single-flight and shared by every role view of the same filters. */
  const scanOf = (f: ReturnType<typeof filterOf>) => cachedScan(`scan:${JSON.stringify(f)}`, async () => {
    const [rows, bans, total] = await Promise.all([read("championRows", f), read("bans", f), read("matchCount", f)]);
    return { rows, bans, total };
  }, ttlOf(f));
  /** M.6: views over several patches ("All patches") block the server for many seconds and barely move, so they live 6 hours; one-patch views stay 10 minutes. */
  const ttlOf = (f: { patches?: string[] }) => ((f.patches?.length ?? 0) > 1 ? REFERENCE_TTL : 10 * MIN);
  async function summaries(f: ReturnType<typeof filterOf>, role?: Role): Promise<{ list: ChampionSummary[]; total: number }> {
    const { champs } = await dd(), scan = await scanOf(f), byId = new Map([...champs].map(([key, c]) => [c.id, { key, ...c }])), bans = new Map(scan.bans.map((b) => [b.k, b.n]));
    // Always read every role, so a champion's share in each role is known. Asking for one role then keeps only champions that really play it:
    // a champion with a handful of games in a role it is not played in (an off-role pick, a role-detection miss) is not shown there.
    const per = new Map<string, { games: number; wins: number; byRole: Map<Role, { games: number; wins: number }> }>();
    for (const r of scan.rows) {
      const e = per.get(r.champion) ?? { games: 0, wins: 0, byRole: new Map() };
      e.games += r.games; e.wins += r.wins;
      if (r.role) { const x = e.byRole.get(r.role as Role) ?? { games: 0, wins: 0 }; x.games += r.games; x.wins += r.wins; e.byRole.set(r.role as Role, x); }
      per.set(r.champion, e);
    }
    const list = [...per].flatMap(([id, e]) => {
      const c = byId.get(id); if (!c) return [];
      const roles = [...e.byRole].filter(([, x]) => isRealRole(x.games, e.games)).sort((a, b) => b[1].games - a[1].games);
      const mine = role ? e.byRole.get(role) : undefined;
      if (role && (!mine || !isRealRole(mine.games, e.games))) return [];
      return [{ id, name: c.name, tags: c.tags ?? [], games: mine?.games ?? e.games, wins: mine?.wins ?? e.wins, bans: bans.get(c.key) ?? 0, roles: roles.map(([r]) => r) }];
    });
    return { list, total: scan.total };
  }

  app.get<{ Querystring: { role?: string; patch?: string; region?: string; rank?: string } }>("/v1/champions", async (req): Promise<ChampionList> => {
    const f = filterOf(req.query), { list, total } = await summaries(f, roleOfQuery(req.query.role));
    return { patch: f.label, totalGames: total, champions: list };
  });

  app.get<{ Params: { id: string }; Querystring: { role?: string; patch?: string; region?: string; rank?: string; lite?: string } }>("/v1/champions/:id", async (req): Promise<ChampionDetail> => cachedScan(`champ:${req.params.id}:${JSON.stringify(req.query)}`, async () => {
    // With `role`, games / wins are that role's only (like the tier list row); without it, all roles together. `roles` always lists every real role. Bans are not tied to a role.
    const f = filterOf(req.query), { list, total } = await summaries(f, roleOfQuery(req.query.role)), me = list.find((c) => c.id === req.params.id);
    if (!me) throw new HttpError(404, "No collected games for this champion with these filters");
    // M.1b: `?lite=1` = the summary only (what the app uses); builds, runes and matchups come back empty. They need the item WPA over every game row of the champion (seconds), and the app reads them from /build and /relations instead.
    if (req.query.lite === "1") return { ...me, totalGames: total, builds: [], runes: [], matchups: [] };
    const data = await dd(), line = (name: string, r: { games: number; wins: number }, id?: number | string): StatLine => ({ name, games: r.games, wins: r.wins, ...(id !== undefined ? { id } : {}) });
    const nameOf = (id: string) => [...data.champs.values()].find((c) => c.id === id)?.name ?? id;
    const completed = (await read("items", req.params.id, f)).filter((i) => isFinished(data.items.get(i.id))); // finished items only: the one shared rule, which also counts the five support upgrades
    const wpas = itemWpas(await read("buildRows", req.params.id, f), data.items);   // Win Probability Added per item (all roles of this champion)
    return { ...me, totalGames: total,
      builds: completed.slice(0, 6).map((i) => ({ ...line(data.items.get(i.id)!.name, i, i.id), ...(wpas.has(i.id) ? { wpa: wpas.get(i.id) } : {}) })),
      runes: (await read("keystones", req.params.id, f)).map((k) => line(data.runes.get(k.id) ?? `Rune ${k.id}`, k, k.id)),
      matchups: (await read("matchups", req.params.id, f)).map((m) => line(nameOf(m.name), m, m.name)) };
  }));

  /**
   * Lane matchups and teammate synergies of a champion in one role (default: its busiest role), each with the other champion's own
   * games in its role, so the client can compare the pairing with what the two win rates predict. Empty lists = no collected games.
   */
  app.get<{ Params: { id: string }; Querystring: { role?: string; patch?: string; region?: string; rank?: string } }>("/v1/champions/:id/relations", async (req): Promise<ChampionRelations> => cachedScan(`relations:${req.params.id}:${JSON.stringify(req.query)}`, async () => {
    const f = filterOf(req.query), data = await dd(), { rows } = await scanOf(f), champion = req.params.id; // M.6: the shared scan, never its own
    const base = new Map(rows.filter((r) => r.role).map((r) => [`${r.champion}|${r.role}`, { games: r.games, wins: r.wins }]));
    const mine = rows.filter((r) => r.champion === champion && r.role).sort((a, b) => b.games - a.games);
    const role = roleOfQuery(req.query.role) ?? (mine[0]?.role as Role | undefined);
    const own = role ? base.get(`${champion}|${role}`) : undefined;
    if (!role || !own) return { champion, role: role ?? null, base: { games: 0, wins: 0 }, matchups: [], synergies: [] };
    const nameOf = (id: string) => [...data.champs.values()].find((c) => c.id === id)?.name ?? id;
    const line = (r: { champion: string; role: string; games: number; wins: number }): RelationLine => { const b = base.get(`${r.champion}|${r.role}`) ?? { games: r.games, wins: 0 };
      return { champion: r.champion, name: nameOf(r.champion), role: r.role as Role, games: r.games, wins: r.wins, baseGames: b.games, baseWins: b.wins }; };
    const [rel, lane] = await Promise.all([read("relations", champion, role, f), read("laneDiffs", champion, role, f)]);
    return { champion, role, base: own, matchups: rel.matchups.map((r) => { const l = line(r), d = lane.get(r.champion); return d ? { ...l, lane: d } : l; }), synergies: rel.synergies.map(line) };
  }, ttlOf(filterOf(req.query))));

  /**
   * One champion's games and wins per game-length bucket (under 20, 20-25, 25-30, 30-35, 35+ minutes) in one role (default: its busiest). Counts only:
   * the client shrinks and labels them with `lengthCurve` (stats-core). The patch, region and rank filters apply.
   */
  app.get<{ Params: { id: string }; Querystring: { role?: string; patch?: string; region?: string; rank?: string } }>("/v1/champions/:id/lengths", async (req): Promise<ChampionLengths> => cachedScan(`lengths:${req.params.id}:${JSON.stringify(req.query)}`, async () => {
    const f = filterOf(req.query), champion = req.params.id;
    const mine = (await scanOf(f)).rows.filter((r) => r.champion === champion && r.role).sort((a, b) => b.games - a.games);
    const role = roleOfQuery(req.query.role) ?? (mine[0]?.role as Role | undefined);
    if (!role) return { champion, role: null, buckets: [] };
    return { champion, role, buckets: await read("championLengths", champion, role, f) };
  }, ttlOf(filterOf(req.query))));

  /** Patch comparisons always span every kept patch (newest first): the patch filter is ignored, region and rank still apply. */
  const patchScope = (q: { region?: string; rank?: string }) => filterOf({ region: q.region, rank: q.rank, patch: "all" });

  /**
   * One champion across the kept patches (newest first): its games and wins in one role (default: its busiest), its bans and the size of each
   * patch. The client turns neighbouring patches into changes with `patchDelta` (stats-core), so this only reports counts.
   */
  app.get<{ Params: { id: string }; Querystring: { role?: string; region?: string; rank?: string } }>("/v1/champions/:id/patches", async (req): Promise<ChampionPatches> => cachedScan(`patches:${req.params.id}:${JSON.stringify(req.query)}`, async () => {
    const f = patchScope(req.query), data = await dd(), champion = req.params.id, key = [...data.champs].find(([, c]) => c.id === champion)?.[0];
    const rows = await read("championRowsByPatch", f, champion), perRole = new Map<string, number>();
    for (const r of rows) if (r.role) perRole.set(r.role, (perRole.get(r.role) ?? 0) + r.games);
    const role = roleOfQuery(req.query.role) ?? ([...perRole].sort((a, b) => b[1] - a[1])[0]?.[0] as Role | undefined);
    if (!role) return { champion, role: null, patches: [] };
    // M.6: the same for every champion, so counted once (it was 3 s per champion opened).
    const { matches, bans } = await memoScan(`patchtotals:${JSON.stringify(f)}`, async () => { const [matches, bans] = await Promise.all([read("matchesByPatch", f), read("bansByPatch", f)]); return { matches, bans }; }, ttlOf(f));
    const patches = (f.patches ?? []).map((patch): PatchPoint => { const r = rows.find((x) => x.patch === patch && x.role === role);
      return { patch, games: r?.games ?? 0, wins: r?.wins ?? 0, bans: key !== undefined ? bans.get(`${patch}|${key}`) ?? 0 : 0, matches: matches.get(patch) ?? 0 }; });
    return { champion, role, patches };
  }));

  /**
   * The newest patch next to the one before it, for every champion that really plays `role` (same 10% rule as the tier list). Needs data in two
   * patches; otherwise `previous` is null and `rows` is empty. Counts only: the client computes the changes with `patchDelta` (stats-core).
   */
  app.get<{ Querystring: { role?: string; region?: string; rank?: string } }>("/v1/patch-trends", async (req): Promise<PatchTrends> => {
    const role = roleOfQuery(req.query.role);
    if (!role) throw new HttpError(400, "role is required (TOP, JUNGLE, MID, ADC or SUPPORT)");
    return cachedScan(`trends:${JSON.stringify(req.query)}`, () => patchTrends(role, req.query));
  });
  /**
   * M.3c: champion rows of ONE patch, cached per patch. An older patch hardly changes (the collector only adds late games), so it lives 24 hours and is read from the
   * persistent cache after a restart; only the newest patch is rescanned every 10 minutes (small).
   */
  async function patchRows(f: ReturnType<typeof patchScope>, patch: string) {
    return cached(`prows:${patch}:${JSON.stringify({ platform: f.platform, brackets: f.brackets })}`, patch === store.latestPatch() ? 10 * MIN : 24 * 60 * MIN, () => read("championRowsByPatch", { ...f, patches: [patch] }));
  }
  async function patchTrends(role: Role, query: { region?: string; rank?: string }): Promise<PatchTrends> {
    const f = patchScope(query), [patch, previous] = f.patches ?? [];
    if (!patch || !previous) return { patch: patch ?? null, previous: null, role, rows: [] };
    const two = { ...f, patches: [patch, previous] };   // M.3c: only these two patches are compared, so only they are scanned (the scan used to cover all 5 and took 53 s)
    const data = await dd(), { matches, bans } = await memoScan(`trendscan:${JSON.stringify({ region: query.region, rank: query.rank })}`, async () => { const [matches, bans] = await Promise.all([read("matchesByPatch", two), read("bansByPatch", two)]); return { matches, bans }; }),
      scanRows = [...(await patchRows(two, patch)), ...(await patchRows(two, previous))], byId = new Map([...data.champs].map(([key, c]) => [c.id, { key, name: c.name }]));
    type Acc = { all: number; role: Record<string, { games: number; wins: number }> };
    const per = new Map<string, Acc>();
    for (const r of scanRows) {
      if (r.patch !== patch && r.patch !== previous) continue;
      const e = per.get(r.champion) ?? { all: 0, role: {} }; e.all += r.games;
      if (r.role === role) e.role[r.patch] = { games: r.games, wins: r.wins };
      per.set(r.champion, e);
    }
    const point = (id: string, p: string, e: Acc): PatchPoint => ({ patch: p, games: e.role[p]?.games ?? 0, wins: e.role[p]?.wins ?? 0, bans: bans.get(`${p}|${byId.get(id)!.key}`) ?? 0, matches: matches.get(p) ?? 0 });
    const rows = [...per].flatMap(([id, e]): PatchTrendRow[] => {
      const c = byId.get(id), inRole = (e.role[patch]?.games ?? 0) + (e.role[previous]?.games ?? 0);
      if (!c || !isRealRole(inRole, e.all)) return [];
      return [{ id, name: c.name, cur: point(id, patch, e), prev: point(id, previous, e) }];
    }).sort((a, b) => a.id.localeCompare(b.id));
    return { patch, previous, role, rows };
  }

  /**
   * The saved build responses live in the database (`kv`), so they SURVIVE a redeploy, and a multi-patch filter keeps them 6 hours. Raise this number
   * whenever the build logic changes what a response contains (build types, their cut-offs, the block fields), so the new code is not hidden behind old answers.
   * 2: build types need 3% of the games instead of 5% (Q.1, Q.3).
   */
  const BUILD_CACHE_VERSION = 2;
  /** Rune pages, summoner spells and final items of collected games for one champion. role is optional; an empty result means no collected games with these filters. */
  app.get<{ Params: { id: string }; Querystring: { role?: string; patch?: string; region?: string; rank?: string } }>("/v1/champions/:id/build", async (req): Promise<ChampionBuild> => cachedScan(`build:${BUILD_CACHE_VERSION}:${req.params.id}:${JSON.stringify(req.query)}`, async () => {
    const f = filterOf(req.query), role = roleOfQuery(req.query.role), data = await dd();
    const rows = await read("buildRows", req.params.id, f, role), blocks = buildBlocks(rows, data.items, role ?? null);
    return { ...computeBuild(req.params.id, role ?? null, rows), ...(blocks.types.length ? { blocks } : {}) };
  }, ttlOf(filterOf(req.query))));

  /** Every region and rank is always offered (counts may be zero while the collector fills in). Ranks are cumulative: Emerald = Emerald and above. */
  /** Counts follow the active filters (patch, region, rank as on every stats route): each menu shows the games its options would give with the other two filters applied. */
  app.get<{ Querystring: { patch?: string; region?: string; rank?: string } }>("/v1/filters", async (req): Promise<FilterOptions> => {
    const f = store.facets(filterOf(req.query)), count = (list: { id: string; matches: number }[], id: string) => list.find((x) => x.id === id)?.matches ?? 0;
    const latest = latestPatches(store.recentPatches(), patchGames, deps.latestMinGames ?? 0);
    return { platforms: PLATFORM_IDS.map((id) => ({ id, matches: count(f.platforms, id) })), patches: f.patches, latestPatches: latest.patches,
      ranks: TIERS.map((id, i) => ({ id, matches: TIERS.slice(i).reduce((s, t) => s + count(f.ranks, t), 0) })) };
  });
  app.get<{ Querystring: { patch?: string; region?: string; rank?: string } }>("/v1/draft/data", async (req) => {
    const f = filterOf(req.query);
    return cached(`draft:${JSON.stringify(f)}`, ttlOf(f), async () => ({ ...(await read("draftStats", f)), patch: f.label }), staleOf(ttlOf(f)));
  });
  /**
   * Today's Master+ cut-offs on one platform (RC.1, RC.4): LP of the last Challenger and Grandmaster seat of the pooled Master+ ladder, so the client can
   * draw how far a Master or Grandmaster player is from the next tier. Three Riot calls (the Master list is big), cached for an hour per platform.
   */
  app.get<{ Params: { platform: string } }>("/v1/ladder/:platform/cutoffs", async (req): Promise<ApexCutoffs> => {
    const platform = livePlatform(req.params.platform.toLowerCase());
    if (!PLATFORM_IDS.includes(platform)) throw new HttpError(400, "Unknown platform");
    return cached<ApexCutoffs>(`cutoffs:v2:${platform}`, 60 * MIN, async () => {
      const [master, grandmaster, challenger] = await Promise.all([riot.apexLeague(platform, "MASTER"), riot.apexLeague(platform, "GRANDMASTER"), riot.apexLeague(platform, "CHALLENGER")]);
      return apexCutoffs(platform, { master, grandmaster, challenger }, new Date(now()).toISOString());
    });
  });
  /**
   * Ladder tab (L.1): the Master+ players of a platform and queue (`?queue=solo|flex`), ranked by LP, filtered by tier (`?tier=CHALLENGER,MASTER`), one page at a time
   * (`?offset=`, `?limit=` 1 to 100, default 50). Three Riot calls per platform and queue, cached for 10 minutes. The rows have no names and champions yet:
   * the client asks for those per visible row (next route), so a page never costs 100 Riot calls at once.
   */
  app.get<{ Params: { platform: string }; Querystring: { queue?: string; tier?: string; offset?: string; limit?: string } }>("/v1/ladder/:platform", async (req): Promise<LadderPage> => {
    const platform = livePlatform(req.params.platform.toLowerCase());
    if (!PLATFORM_IDS.includes(platform)) throw new HttpError(400, "Unknown platform");
    const queue: LadderQueue = req.query.queue === "flex" ? "flex" : "solo";
    const offset = Math.max(0, Math.floor(Number(req.query.offset)) || 0), limit = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit)) || 50));
    const ladder = await cached<{ rows: LadderRow[]; at: string }>(`ladder:v1:${platform}:${queue}`, 10 * MIN, async () => {
      const q = RIOT_QUEUE[queue], [master, grandmaster, challenger] = await Promise.all([riot.apexLeague(platform, "MASTER", q), riot.apexLeague(platform, "GRANDMASTER", q), riot.apexLeague(platform, "CHALLENGER", q)]);
      if ([master, grandmaster, challenger].some((l) => l.entries.length > 0) && ![master, grandmaster, challenger].some((l) => l.entries.some((e) => e.puuid))) throw new HttpError(502, "Riot's ladder list has no player ids");
      return { rows: buildLadder(platform, queue, { master, grandmaster, challenger }), at: new Date(now()).toISOString() };
    });
    return { platform, queue, offset, ...pageLadder(ladder.rows, parseTiers(req.query.tier), offset, limit), at: ladder.at };
  });
  /**
   * Name and top 3 champions of one ladder row (L.1). Two Riot calls (account by puuid, cached 7 days; mastery, cached 6 hours and shared with the profile), so the
   * client asks per visible row. A failed half comes back empty (null name / no champions) instead of failing the row. Champions are the highest mastery points
   * (all time): Riot has no "most played this season" without reading every player's matches.
   */
  app.get<{ Params: { platform: string; puuid: string } }>("/v1/ladder/:platform/players/:puuid", async (req): Promise<LadderPlayer> => {
    const platform = livePlatform(req.params.platform.toLowerCase()), { puuid } = req.params;
    if (!PLATFORM_IDS.includes(platform)) throw new HttpError(400, "Unknown platform");
    if (!/^[\w-]{1,100}$/.test(puuid)) throw new HttpError(400, "Bad player id");
    const [riotId, champions] = await Promise.all([
      cached<string>(`acctp:${puuid}`, 7 * DAY, async () => { const a = await riot.accountByPuuid(puuid, regionOf(platform)); return `${a.gameName}#${a.tagLine}`; }).catch(() => null),
      cached(`mastery:${platform}:${puuid}`, 6 * 60 * MIN, () => riot.mastery(puuid, platform, 8)).then(async (l) => toMastery(l, (await dd()).champs).slice(0, 3)).catch(() => [] as MasteryEntry[]),
    ]);
    return { puuid, riotId, champions };
  });
  /** Your own recent champion pool (last 20 games, split by role) plus your top 30 mastery champions, for personalised draft suggestions. */
  app.get<{ Params: { riotId: string }; Querystring: { games?: string } }>("/v1/players/:riotId/pool", async (req): Promise<PoolEntry[]> => {
    const acct = await identity(req.params.riotId), platform = await homePlatform(acct.puuid), region = regionOf(platform), data = await dd();
    const n = poolGames(req.query.games);   // 20 for the draft; the profile sidebar asks for 50 (the window of its other panels)
    const ids = await cached<string[]>(`ids:${acct.puuid}:0:${n}`, 2 * MIN, () => riot.matchIds(acct.puuid, region, 0, n));
    const pool = new Map<string, PoolEntry>();
    const games = await Promise.all(ids.map((id) => matchOf(id, region)));   // M.3a: all at once (a cold lookup was 20 Riot calls one after another)
    for (const m of games) {
      const s = toMatchSummary(m, acct.puuid); if (!s) continue;
      const e = pool.get(s.champion) ?? { champion: s.champion, games: 0, wins: 0, points: 0 }; e.games++; if (s.win) e.wins++; pool.set(s.champion, e);
      if (s.role) { // the same games split by role, so the draft can leave out champions you only play elsewhere
        const byRole = (e.byRole ??= []), r = byRole.find((x) => x.role === s.role) ?? (byRole[byRole.push({ role: s.role, games: 0, wins: 0 }) - 1]); r.games++; if (s.win) r.wins++;
      }
    }
    for (const m of toMastery(await cached(`mastery30:${platform}:${acct.puuid}`, 10 * MIN, () => riot.mastery(acct.puuid, platform, 30)), data.champs)) {
      const e = pool.get(m.champion) ?? { champion: m.champion, games: 0, wins: 0, points: 0 }; e.points = m.points; pool.set(m.champion, e);
    }
    return [...pool.values()].sort((x, y) => y.games - x.games || y.points - x.points);
  });



  // ---- Post-game recap: one finished game vs collected averages, your own recent games, and the lobby ----
  const MIN_BASELINE = 30; // fewer collected games than this is too noisy to compare against
  const tierLabel = (t: string) => t[0] + t.slice(1).toLowerCase(), roleLabel = (r: string) => (r === "ADC" ? "ADC" : r[0] + r.slice(1).toLowerCase());
  app.get<{ Params: { riotId: string }; Querystring: { matchId?: string } }>("/v1/players/:riotId/recap", async (req): Promise<PostGameRecap> => {
    const acct = await identity(req.params.riotId), platform = await homePlatform(acct.puuid), region = regionOf(platform);
    const ids = await cached<string[]>(`ids:${acct.puuid}:0:20`, 2 * MIN, () => riot.matchIds(acct.puuid, region, 0, 20));
    const matchId = req.query.matchId ?? ids[0];
    if (!matchId) throw new HttpError(404, "No games found for this player");
    if (!PLATFORM_IDS.includes(matchId.split("_")[0]?.toLowerCase() ?? "")) throw new HttpError(400, "Unknown match id");
    const match = await matchOf(matchId, regionOf(matchId.split("_")[0]!.toLowerCase())), me = match.info.participants.find((p) => p.puuid === acct.puuid);
    if (!me) throw new HttpError(404, "This player was not in that match");
    const data = await dd(), names = new Map([...data.champs.values()].map((c) => [c.id, c.name])), role = roleOf(me.teamPosition);
    // Baseline: the most specific group of collected Ranked Solo games with enough data (same champion + role + rank, then looser).
    let baseline: { label: string; avg: PerGame; games: number } | null = null;
    if (role) {
      const tier = (await cached(`league:${platform}:${acct.puuid}`, 10 * MIN, () => riot.league(acct.puuid, platform)).catch(() => [])).find((e) => e.queueType === "RANKED_SOLO_5x5")?.tier;
      const myChamp = canonicalChampionId(me.championName), champ = names.get(myChamp) ?? myChamp;
      const tries = [...(tier ? [{ champion: myChamp, bracket: tier, label: `${tierLabel(tier)} ${champ} ${roleLabel(role)}` }] : []), { champion: myChamp, bracket: undefined, label: `${champ} ${roleLabel(role)}, all ranks` },
        ...(tier ? [{ champion: undefined, bracket: tier, label: `${tierLabel(tier)} ${roleLabel(role)}` }] : []), { champion: undefined, bracket: undefined, label: `${roleLabel(role)}, all ranks` }];
      for (const t of tries) {
        const a = await memoScan(`avg:${role}:${t.champion ?? ""}:${t.bracket ?? ""}`, () => read("averages", { role, champion: t.champion, bracket: t.bracket }), REFERENCE_TTL);
        if (a.games >= MIN_BASELINE) { baseline = { label: `${t.label} (Ranked Solo)`, avg: a, games: a.games }; break; }
      }
    }
    // Your other recent games in the same role (cached matches are free; the first lookup may fetch a few).
    const others = ids.filter((id) => id !== matchId).slice(0, 10), personal: PerGame[] = [];
    const loaded = await Promise.all(others.map((id) => matchOf(id, region).catch(() => null)));   // M.3a: parallel, same order
    for (const m of loaded) {
      const p = m?.info.participants.find((x) => x.puuid === acct.puuid);
      if (m && p && roleOf(p.teamPosition) === role && role) personal.push(perGame(p, m.info.gameDuration));
    }
    return toRecap(match, acct.puuid, { names, baseline, personal });
  });

  // ---- Live game scouting (Spectator-v5). Uses only what the loading screen shows, plus public rank data. ----
  app.get<{ Params: { riotId: string } }>("/v1/live/:riotId", async (req): Promise<LiveResult> => {
    const acct = await identity(req.params.riotId), platform = await homePlatform(acct.puuid);
    // 45 s cache: the same lookup (and the app's 30 s refresh) never spends more than one Spectator call, and the ten rank lookups are reused.
    return cached<LiveResult>(`live:${platform}:${acct.puuid}`, 45_000, async () => {
      let game: RiotActiveGame;
      try { game = await riot.activeGame(acct.puuid, platform); }
      catch (e) { if (e instanceof HttpError && e.status === 404) return { inGame: false }; throw e; }
      const data = await dd(), entries = new Map<string, LeagueEntry[]>();
      // A failed rank lookup for one player must not break the whole screen: that player just shows no rank.
      await Promise.all(game.participants.flatMap((p) => (p.puuid && !p.bot ? [p.puuid] : [])).map(async (puuid) => {
        entries.set(puuid, await cached(`league:${platform}:${puuid}`, 10 * MIN, () => riot.league(puuid, platform)).catch(() => []));
      }));
      const pop = new Map<string, { games: number; wins: number }>();
      for (const r of await read("championRows", { patches: store.recentPatches(1) })) { const e = pop.get(r.champion) ?? { games: 0, wins: 0 }; e.games += r.games; e.wins += r.wins; pop.set(r.champion, e); }
      return toLiveGame(game, { youPuuid: acct.puuid, champs: data.champs, entries, pop });
    });
  });

  // Role history of the ten live players (the spectator data has no roles). Slow and call-hungry (up to 8 x (1 + 5) Riot calls at normal priority, cached for 30 min), so the app asks after the game is shown.
  app.get<{ Params: { riotId: string } }>("/v1/live/:riotId/roles", async (req): Promise<LiveRoleHistory> => {
    const acct = await identity(req.params.riotId), platform = await homePlatform(acct.puuid), region = regionOf(platform);
    let game: RiotActiveGame;
    try { game = await cached(`liveg:${platform}:${acct.puuid}`, 45_000, () => riot.activeGame(acct.puuid, platform)); }
    catch (e) { if (e instanceof HttpError && e.status === 404) return { players: [] }; throw e; }
    const players = await Promise.all(game.participants.filter((p) => p.puuid && !p.bot && p.spell1Id !== 11 && p.spell2Id !== 11).map(async (p) => {
      // One player failing (rate limit, private data) must not break the others: that player simply has no history.
      try {
        const ids = await cached(`ids:${region}:${p.puuid}`, 30 * MIN, () => riot.matchIds(p.puuid!, region, 0, HISTORY_GAMES));
        const ms = await Promise.all(ids.map((id) => cached<RiotMatch>(`match:${id}`, Infinity, () => riot.match(id, region))));
        return { ...roleCounts(ms, p.puuid!), riotId: p.riotId || "" };
      } catch (e) { app.log.warn(`live roles: ${p.riotId} failed: ${(e as Error).message}`); return { riotId: p.riotId || "", games: 0, roles: {} }; }
    }));
    return { players };
  });

  // ---- Collector control (POSTs need a custom header, so other websites cannot trigger them from your browser) ----
  const guard = (req: { headers: Record<string, unknown> }) => {
    if (req.headers["x-apex"] !== "1") throw new HttpError(403, "Missing X-Apex header");
    // S.5c: with APEX_ADMIN_TOKEN set, starting/stopping the collector also needs it (header X-Apex-Admin). The shared access token alone is not enough.
    if (deps.adminToken) {
      const want = Buffer.from(deps.adminToken), got = Buffer.from(String(req.headers["x-apex-admin"] ?? ""));
      if (got.length !== want.length || !timingSafeEqual(got, want)) throw new HttpError(403, "Missing or wrong admin token");
    }
  };
  // A failed request is retried and usually a blip, so only a recent error (or a fatal one such as a bad key) is shown. An old one would stay on screen forever.
  const collectorStatus = () => ({ ...collector.status, lastError: collector.status.lastError && (collector.status.fatal || now() - collector.status.lastErrorAt < 3 * MIN) ? collector.status.lastError : null, ...store.counts(), latestPatch: store.latestPatch() ?? null, ladders: collector.progress(), workers: collector.cfg.concurrency });
  app.get("/v1/collector", async () => collectorStatus());
  app.post("/v1/collector/start", async (req) => { guard(req); collector.start(); return collectorStatus(); });
  app.post("/v1/collector/stop", async (req) => { guard(req); collector.stop(); return collectorStatus(); });
  return app;
}
