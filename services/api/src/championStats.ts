import type { ChampionStatsEntry, PlayerChampionStats } from "@apex/schema";
import { canonicalChampionId } from "./champions";
import type { RiotMatch } from "./riot";
import type { PlayerGame } from "./playerHistory";

/** Shorter games are remakes: they say nothing about the champion. */
const REMAKE_SECONDS = 300;
/** Arena has duo sub-teams inside one `teamId`, so team kills (and kill participation) cannot be read from it. */
const ARENA = new Set([1700, 1710, 1740, 1750]);

/**
 * Per-champion table over the given games (newest first). Per-minute numbers are summed totals over summed time, so long games
 * weigh more; KP is (kills + assists) over team kills, summed the same way. `kills`/`deaths`/`assists` are totals. Pure.
 */
export function toChampionStats(matches: readonly RiotMatch[], puuid: string): PlayerChampionStats {
  const by = new Map<string, { games: number; wins: number; kills: number; deaths: number; assists: number; kpOwn: number; kpTeam: number; damage: number; cs: number; seconds: number; last: boolean[] }>();
  let games = 0;
  for (const m of matches) {
    const me = m.info.participants.find((p) => p.puuid === puuid);
    if (!me || m.info.gameDuration < REMAKE_SECONDS) continue;
    games++;
    const champion = canonicalChampionId(me.championName);
    const e = by.get(champion) ?? { games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, kpOwn: 0, kpTeam: 0, damage: 0, cs: 0, seconds: 0, last: [] };
    e.games++; if (me.win) e.wins++;
    e.kills += me.kills; e.deaths += me.deaths; e.assists += me.assists;
    e.damage += me.totalDamageDealtToChampions; e.cs += me.totalMinionsKilled + me.neutralMinionsKilled; e.seconds += m.info.gameDuration;
    if (!ARENA.has(m.info.queueId)) {
      const team = m.info.participants.filter((p) => p.teamId === me.teamId).reduce((s, p) => s + p.kills, 0);
      if (team > 0) { e.kpOwn += me.kills + me.assists; e.kpTeam += team; }
    }
    if (e.last.length < 5) e.last.push(me.win);
    by.set(champion, e);
  }
  const champions: ChampionStatsEntry[] = [...by].map(([champion, e]) => ({
    champion, games: e.games, wins: e.wins, kills: e.kills, deaths: e.deaths, assists: e.assists, kp: e.kpTeam ? e.kpOwn / e.kpTeam : null,
    damagePerMin: e.damage / (e.seconds / 60), csPerMin: e.cs / (e.seconds / 60), last: e.last,
  })).sort((a, b) => b.games - a.games || b.wins - a.wins || a.champion.localeCompare(b.champion));
  return { games, champions };
}

/**
 * The same table from stored games (P.4d2, rows newest first, as `store.playerGames` returns them): the whole season instead of the latest N games.
 * Same rules as `toChampionStats` (remakes skipped, KP and per-minute numbers as sums over sums); the stored `kpTeam` is 0 where a team total says nothing (Arena). Pure.
 */
export function gamesToChampionStats(rows: readonly PlayerGame[], goldDiffs?: ReadonlyMap<string, number>): PlayerChampionStats {
  const by = new Map<string, { games: number; wins: number; kills: number; deaths: number; assists: number; kpOwn: number; kpTeam: number; damage: number; cs: number; seconds: number; last: boolean[]; gd: number; gdGames: number }>();
  let games = 0;
  for (const r of rows) {
    if (r.seconds < REMAKE_SECONDS) continue;
    games++;
    const e = by.get(r.champion) ?? { games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, kpOwn: 0, kpTeam: 0, damage: 0, cs: 0, seconds: 0, last: [], gd: 0, gdGames: 0 };
    e.games++; if (r.win) e.wins++;
    const gd = goldDiffs?.get(r.matchId); if (gd !== undefined) { e.gd += gd; e.gdGames++; }   // only games with a timeline for both players
    e.kills += r.kills; e.deaths += r.deaths; e.assists += r.assists; e.damage += r.damage; e.cs += r.cs; e.seconds += r.seconds; e.kpOwn += r.kpOwn; e.kpTeam += r.kpTeam;
    if (e.last.length < 5) e.last.push(r.win);
    by.set(r.champion, e);
  }
  const champions: ChampionStatsEntry[] = [...by].map(([champion, e]) => ({
    champion, games: e.games, wins: e.wins, kills: e.kills, deaths: e.deaths, assists: e.assists, kp: e.kpTeam ? e.kpOwn / e.kpTeam : null,
    damagePerMin: e.damage / (e.seconds / 60), csPerMin: e.cs / (e.seconds / 60), last: e.last,
    ...(goldDiffs ? { goldDiff15: e.gdGames ? Math.round((e.gd / e.gdGames) * 10) / 10 : null, timelineGames: e.gdGames } : {}),
  })).sort((a, b) => b.games - a.games || b.wins - a.wins || a.champion.localeCompare(b.champion));
  return { games, champions };
}
