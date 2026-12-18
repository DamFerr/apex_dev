import { matchesQueueFilter, type QueueFilter } from "@apex/schema";
import { canonicalChampionId } from "./champions";
import { roleOf } from "./mapping";
import type { RiotMatch } from "./riot";

/** P.4d1: one player's own row of one match, the compact record behind the profile history (match list, Champions tab, season totals). */
export interface PlayerGame {
  puuid: string; matchId: string; /** ms since epoch (game creation) */ startedAt: number; queue: number; champion: string; role: string | null; win: boolean;
  kills: number; deaths: number; assists: number; cs: number; damage: number; seconds: number;
  /** Kills + assists of the player and kills of the team (0 / 0 where the team total says nothing, as in Arena): kill participation = sum(kpOwn) / sum(kpTeam). */
  kpOwn: number; kpTeam: number;
}

/** The ranked year the profile history counts: from the season start (Jan 8 2026, noon; servers differ by a few hours, which only matters for a game played in that window). Update on the 27.1 season start. */
export const SEASON = { year: 2026, startSec: Date.UTC(2026, 0, 8, 12) / 1000 };

/** Arena has duo sub-teams inside one `teamId`, so team kills cannot be read from it. */
const ARENA = new Set([1700, 1710, 1740, 1750]);

/** The player's row of a match, or null when the player is not in it. Pure. */
export function toPlayerGame(m: RiotMatch, puuid: string): PlayerGame | null {
  const me = m.info.participants.find((p) => p.puuid === puuid);
  if (!me) return null;
  const team = ARENA.has(m.info.queueId) ? 0 : m.info.participants.filter((p) => p.teamId === me.teamId).reduce((s, p) => s + p.kills, 0);
  return {
    puuid, matchId: m.metadata.matchId, startedAt: m.info.gameCreation, queue: m.info.queueId, champion: canonicalChampionId(me.championName), role: roleOf(me.teamPosition), win: me.win,
    kills: me.kills, deaths: me.deaths, assists: me.assists, cs: me.totalMinionsKilled + me.neutralMinionsKilled, damage: me.totalDamageDealtToChampions, seconds: m.info.gameDuration,
    kpOwn: team > 0 ? me.kills + me.assists : 0, kpTeam: team,
  };
}

export interface SyncProgress { running: boolean; done: number; total: number; error?: string }
export interface SyncDeps {
  /** Ids of games started at or after `sinceSec` (epoch seconds), page by page, newest first. */
  ids(start: number, count: number, sinceSec: number): Promise<string[]>;
  /** One match, loaded at background priority (and kept in the shared match cache). */
  load(id: string): Promise<RiotMatch>;
  newest(): number | null;
  save(rows: PlayerGame[]): void;
  /** Epoch seconds the first sync starts from (the season start). */
  seasonStartSec: number;
  /** U.4a: true when every game from the season start up to `newest()` is stored (no gap below the newest stored game). Rows stored before this flag existed count as complete. */
  complete(): boolean;
  setComplete(flag: boolean): void;
  /** Match ids already stored for this player (used to skip them while a gap is being filled). */
  stored(): Set<string>;
}
const PAGE = 100, CHUNK = 10;

/**
 * Brings one player's stored history up to date. U.4a: loads the NEWEST games first (the Champions tab and the match list fill with recent games within
 * seconds) and saves every chunk. Because the newest stored game is then no longer a safe high-water mark, the stored rows carry a `complete` flag:
 * - complete: only ids after the newest stored game are read (one cheap call when nothing is new);
 * - not complete (a first sync, or one that stopped half way): ALL season ids are read (one cheap call per 100) and the stored ones are skipped, so a gap is filled.
 * A run that has something to load marks the player not complete first and complete again only when it ran to the end, so a run that stops never hides games.
 * Calls `onProgress` after each chunk.
 */
export async function syncPlayerHistory(puuid: string, d: SyncDeps, onProgress: (p: SyncProgress) => void = () => {}): Promise<number> {
  const newest = d.newest(), complete = newest !== null && d.complete(), sinceSec = complete ? Math.floor(newest / 1000) + 1 : d.seasonStartSec, ids: string[] = [];
  for (let start = 0; ; start += PAGE) { const page = await d.ids(start, PAGE, sinceSec); ids.push(...page); if (page.length < PAGE) break; }
  const have = complete ? null : d.stored(), todo = have ? ids.filter((id) => !have.has(id)) : ids;
  let done = 0, added = 0;
  if (todo.length > 0) d.setComplete(false);
  onProgress({ running: todo.length > 0, done, total: todo.length });
  for (let i = 0; i < todo.length; i += CHUNK) {
    const matches = await Promise.all(todo.slice(i, i + CHUNK).map((id) => d.load(id)));
    const rows = matches.map((m) => toPlayerGame(m, puuid)).filter((r): r is PlayerGame => r !== null);
    d.save(rows); added += rows.length; done += matches.length;
    onProgress({ running: done < todo.length, done, total: todo.length });
  }
  d.setComplete(true);
  return added;
}

/**
 * Runs `syncPlayerHistory` at most once at a time per player and remembers its progress (in memory; the stored rows are the real state). A finished sync rests
 * for `restMs` (60 s, 15 s after an error) before the next one may start, so a tab that asks again and again neither floods Riot nor resets the progress it shows.
 */
export function makeHistorySync(run: (puuid: string, onProgress: (p: SyncProgress) => void, low: boolean) => Promise<unknown>, now: () => number = Date.now, restMs = 60_000, errorRestMs = 15_000) {
  const state = new Map<string, SyncProgress & { endedAt?: number }>();
  const get = (puuid: string) => state.get(puuid) ?? { running: false, done: 0, total: 0 };
  return {
    /** U.4b: `low` = background sync (nobody waits); the default is normal priority, for the profile someone is looking at. A sync that already runs keeps the priority it started with. */
    start(puuid: string, low = false): void {
      const s = state.get(puuid);
      if (s?.running || (s?.endedAt !== undefined && now() - s.endedAt < (s.error ? errorRestMs : restMs))) return;
      state.set(puuid, { running: true, done: 0, total: 0 });
      run(puuid, (p) => state.set(puuid, { ...p }), low).then(
        () => state.set(puuid, { ...get(puuid), running: false, endedAt: now() }),
        (e: unknown) => state.set(puuid, { done: get(puuid).done, total: get(puuid).total, running: false, error: e instanceof Error ? e.message : String(e), endedAt: now() }));
    },
    status: (puuid: string): SyncProgress => { const { endedAt: _e, ...p } = get(puuid); return p; },
  };
}

/**
 * P.4d5: match history from the stored season rows. A cursor at or above `STORE_CURSOR` is an offset into the player's stored games that match the
 * filter (`STORE_CURSOR + offset`); a smaller cursor is the old raw Riot offset. The first request picks the source and every later page of that scroll stays
 * on it, so a page never repeats or skips games when the source would change half way.
 */
export const STORE_CURSOR = 1_000_000;

/** One page of ids from the stored rows (newest first), filtered like the Riot path: queue allow-list, champion, role. `nextCursor` is null at the last stored game. */
export function pageStoredGames(rows: PlayerGame[], f: { queue: QueueFilter; champion?: string; role?: string }, offset: number, limit: number): { ids: string[]; nextCursor: number | null } {
  const hit = rows.filter((r) => matchesQueueFilter(f.queue, r.queue) && (!f.champion || r.champion === f.champion) && (!f.role || r.role === f.role));
  const end = offset + limit;
  return { ids: hit.slice(offset, end).map((r) => r.matchId), nextCursor: end < hit.length ? STORE_CURSOR + end : null };
}

/**
 * The stored rows can answer a fresh history request only when nothing newer exists on Riot's side and nothing older is missing: no sync is running, the stored
 * games are `complete` (U.4a: a newest-first sync that stopped leaves a gap below the stored games) and the newest Riot match id is stored. `newestRiotId` is
 * undefined when Riot could not be asked: stored rows are then better than an error.
 */
export const storedHistoryCurrent = (rows: PlayerGame[], newestRiotId: string | undefined, syncRunning: boolean, complete = true): boolean =>
  !syncRunning && complete && rows.length > 0 && (newestRiotId === undefined || rows.some((r) => r.matchId === newestRiotId));
