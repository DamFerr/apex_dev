import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { gamesToChampionStats } from "./championStats";
import { SEASON, type PlayerGame } from "./playerHistory";
import { fakeDD, fakeRiot, idleCollector, matchFixture, memoryCache, seededStore } from "./testkit";

const g = (champion: string, win: boolean, o: Partial<PlayerGame> = {}): PlayerGame => ({ puuid: "me", matchId: Math.random().toString(), startedAt: 1, queue: 420, champion, role: "MID", win,
  kills: 4, deaths: 2, assists: 6, cs: 160, damage: 20000, seconds: 1200, kpOwn: 10, kpTeam: 20, ...o });

describe("gamesToChampionStats", () => {
  it("sums over the whole list, most played first, newest 5 results kept", () => {
    const rows = [g("Lux", true), g("Ahri", false), ...Array.from({ length: 8 }, (_, i) => g("Lux", i % 2 === 0))];
    const s = gamesToChampionStats(rows);
    expect(s.games).toBe(10);                         // no 50 / 100 cut: every stored game counts
    expect(s.champions[0]).toMatchObject({ champion: "Lux", games: 9, kills: 36, kp: 0.5, damagePerMin: 1000, csPerMin: 8 });
    expect(s.champions[0].last).toEqual([true, true, false, true, false]);
  });
  it("skips remakes and has no KP where the team total is unknown", () => {
    const s = gamesToChampionStats([g("Lux", true, { seconds: 200 }), g("Lux", true, { kpOwn: 0, kpTeam: 0 })]);
    expect(s.games).toBe(1); expect(s.champions[0].kp).toBeNull();
  });
  it("an empty list is an empty table", () => { expect(gamesToChampionStats([])).toEqual({ games: 0, champions: [] }); });
});

describe("GET /v1/players/:riotId/champions (season)", () => {
  it("answers from stored season games with sync progress, filters by queue; ?limit= keeps the old table", async () => {
    const riot = fakeRiot(), store = seededStore(), acct = await riot.account("Test", "EUW", "europe"), day = SEASON.startSec * 1000 + 86_400_000;
    store.savePlayerGames([g("Lux", true, { puuid: acct.puuid, matchId: "A", startedAt: day }), g("Ahri", false, { puuid: acct.puuid, matchId: "B", startedAt: day + 1, queue: 440 }),
      g("Lux", true, { puuid: acct.puuid, matchId: "OLD", startedAt: 1_000 })]);   // before the season: not counted
    riot.matchIds = async (_p, _r, _s, c) => (c === 1 ? ["EUW1_1"] : []);
    riot.match = async (id) => matchFixture(id);
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1" });
    const all = (await app.inject({ method: "GET", url: "/v1/players/Test%23EUW/champions" })).json();
    expect(all).toMatchObject({ games: 2, season: SEASON.year, stored: 2, sync: { running: true } });
    const solo = (await app.inject({ method: "GET", url: "/v1/players/Test%23EUW/champions?queue=solo" })).json();
    expect(solo.games).toBe(1); expect(solo.champions[0].champion).toBe("Lux");
    const legacy = (await app.inject({ method: "GET", url: "/v1/players/Test%23EUW/champions?limit=50" })).json();
    expect(legacy.season).toBeUndefined();
    expect((await app.inject({ method: "GET", url: "/v1/players/Test%23EUW/champions?queue=bogus" })).statusCode).toBe(400);
  });
});
