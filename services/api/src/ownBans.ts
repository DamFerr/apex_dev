import type { OwnBan, OwnBans, Role } from "@apex/schema";
import { canonicalChampionId } from "./champions";
import { roleOf } from "./mapping";
import type { RiotMatch } from "./riot";

/**
 * The champions `puuid` banned in one game, or null when it cannot be told. Riot gives each ban a `pickTurn` (1 to 10); turn N is
 * taken to be participant N (blue 1 to 5, red 6 to 10). That is the usual reading, but Riot does not document it, so callers call the result an estimate.
 */
export function ownBanIn(m: RiotMatch, puuid: string): { champion: number; role: Role | null } | null {
  const me = m.info.participants.find((p) => p.puuid === puuid);
  const turn = me?.participantId ?? (me ? m.info.participants.indexOf(me) + 1 : 0);
  if (!me || turn <= 0) return null;
  for (const t of m.info.teams ?? []) for (const b of t.bans) if (b.pickTurn === turn && b.championId > 0) return { champion: b.championId, role: roleOf(me.teamPosition) };
  return null;
}

const top = (counts: Map<string, number>): OwnBan[] => [...counts].map(([champion, count]) => ({ champion, count })).sort((a, b) => b.count - a.count || a.champion.localeCompare(b.champion));

/** Your ban habits over several games: every ban, and the same split by the role you played in that game. `idOf` turns a champion key into its id (unknown keys are dropped). */
export function summariseOwnBans(games: RiotMatch[], puuid: string, idOf: (key: number) => string | undefined): OwnBans {
  const all = new Map<string, number>(), roles = new Map<Role, { games: number; bans: Map<string, number> }>();
  let n = 0;
  for (const m of games) {
    const b = ownBanIn(m, puuid), id = b && idOf(b.champion);
    if (!b || !id) continue;
    const key = canonicalChampionId(id);
    n++; all.set(key, (all.get(key) ?? 0) + 1);
    if (b.role) { const r = roles.get(b.role) ?? { games: 0, bans: new Map() }; r.games++; r.bans.set(key, (r.bans.get(key) ?? 0) + 1); roles.set(b.role, r); }
  }
  return { games: n, all: top(all), byRole: [...roles].map(([role, r]) => ({ role, games: r.games, bans: top(r.bans) })) };
}

/** Games the pool endpoint counts: `?games=` between 20 (default, the draft) and 50 (the profile sidebar). */
export const poolGames = (raw: string | undefined): number => { const n = Math.floor(Number(raw)); return Number.isFinite(n) ? Math.min(50, Math.max(20, n)) : 20; };
