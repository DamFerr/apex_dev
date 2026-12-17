import { describe, expect, it } from "vitest";
import { toChampionStats } from "./championStats";
import type { RiotMatch } from "./riot";

const game = (champ: string, win: boolean, o: { dur?: number; queueId?: number; teamKills?: number } = {}) => ({
  metadata: { matchId: "x" },
  info: { gameDuration: o.dur ?? 1200, queueId: o.queueId ?? 420, participants: [
    { puuid: "me", teamId: 100, championName: champ, win, kills: 4, deaths: 2, assists: 6, totalMinionsKilled: 150, neutralMinionsKilled: 10, totalDamageDealtToChampions: 20000 },
    { puuid: "ally", teamId: 100, kills: o.teamKills ?? 16 },
    { puuid: "enemy", teamId: 200, kills: 30 },
  ] },
}) as unknown as RiotMatch;

describe("toChampionStats", () => {
  it("sums per champion, most played first", () => {
    const s = toChampionStats([game("Lux", true), game("Ahri", false), game("Lux", false)], "me");
    expect(s.games).toBe(3);
    expect(s.champions[0]).toEqual({ champion: "Lux", games: 2, wins: 1, kills: 8, deaths: 4, assists: 12, kp: 0.5, damagePerMin: 1000, csPerMin: 8, last: [true, false] });
    expect(s.champions[1].champion).toBe("Ahri");
  });
  it("keeps the newest 5 results", () => {
    const s = toChampionStats([true, false, true, true, false, false].map((w) => game("Lux", w)), "me");
    expect(s.champions[0].last).toEqual([true, false, true, true, false]);
  });
  it("skips remakes and leaves KP out for Arena", () => {
    const s = toChampionStats([game("Lux", true, { dur: 200 }), game("Lux", true, { queueId: 1700 })], "me");
    expect(s.games).toBe(1);
    expect(s.champions[0].kp).toBeNull();
  });
});
