import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { SEASON, type PlayerGame } from "./playerHistory";
import { fakeDD, fakeRiot, idleCollector, matchFixture, memoryCache, seededStore } from "./testkit";

const g = (matchId: string, o: Partial<PlayerGame> = {}): PlayerGame => ({ puuid: "me", matchId, startedAt: 1, queue: 420, champion: "Lux", role: "MID", win: true,
  kills: 1, deaths: 1, assists: 1, cs: 100, damage: 1000, seconds: 1200, kpOwn: 2, kpTeam: 10, ...o });

describe("U.3 /matches Server-Timing split", () => {
  it("says how long the stored rows, the summaries and the Riot fetches took, and how many matches came from Riot", async () => {
    const riot = fakeRiot(), store = seededStore(), acct = await riot.account("Test", "EUW", "europe"), day = SEASON.startSec * 1000 + 86_400_000;
    store.savePlayerGames(["EUW1_1", "EUW1_2"].map((id, i) => g(id, { puuid: acct.puuid, startedAt: day + i })));
    riot.matchIds = async (_p, _r, start) => (start === 0 ? ["EUW1_2"] : []);
    riot.match = async (id) => matchFixture(id);
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1" });
    const url = "/v1/players/Test%23EUW/matches?limit=2";
    const cold = (await app.inject({ method: "GET", url })).headers["server-timing"] as string;
    expect(cold).toMatch(/^handler;dur=[\d.]+, rows;dur=[\d.]+, summaries;dur=[\d.]+, riot;dur=[\d.]+;desc="2 fetched"$/);
    const warm = (await app.inject({ method: "GET", url })).headers["server-timing"] as string;
    expect(warm).toContain('desc="0 fetched"');   // now in the cache table: no Riot call
  });
});
