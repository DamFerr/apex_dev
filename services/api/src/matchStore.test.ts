import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { pageStoredGames, SEASON, STORE_CURSOR, storedHistoryCurrent, type PlayerGame } from "./playerHistory";
import { fakeDD, fakeRiot, idleCollector, matchFixture, memoryCache, seededStore } from "./testkit";

const g = (matchId: string, o: Partial<PlayerGame> = {}): PlayerGame => ({ puuid: "me", matchId, startedAt: 1, queue: 420, champion: "Lux", role: "MID", win: true,
  kills: 1, deaths: 1, assists: 1, cs: 100, damage: 1000, seconds: 1200, kpOwn: 2, kpTeam: 10, ...o });

describe("pageStoredGames", () => {
  const rows = [g("A"), g("B", { queue: 440, champion: "Ahri" }), g("C"), g("D", { role: "SUPPORT" }), g("E", { queue: 1700 })];
  it("pages the filtered rows exactly, newest first, with a store cursor", () => {
    expect(pageStoredGames(rows, { queue: "all" }, 0, 2)).toEqual({ ids: ["A", "B"], nextCursor: STORE_CURSOR + 2 });
    expect(pageStoredGames(rows, { queue: "all" }, 2, 2)).toEqual({ ids: ["C", "D"], nextCursor: STORE_CURSOR + 4 });
    expect(pageStoredGames(rows, { queue: "all" }, 4, 2).nextCursor).toBeNull();
  });
  it("filters by queue group, champion and role before paging", () => {
    expect(pageStoredGames(rows, { queue: "solo" }, 0, 20).ids).toEqual(["A", "C", "D"]);
    expect(pageStoredGames(rows, { queue: "all", champion: "Ahri" }, 0, 20).ids).toEqual(["B"]);
    expect(pageStoredGames(rows, { queue: "all", role: "SUPPORT" }, 0, 20).ids).toEqual(["D"]);
    expect(pageStoredGames(rows, { queue: "arena" }, 0, 20).ids).toEqual(["E"]);
  });
});

describe("storedHistoryCurrent", () => {
  const rows = [g("A")];
  it("needs rows, no running sync and the newest Riot game stored", () => {
    expect(storedHistoryCurrent(rows, "A", false)).toBe(true);
    expect(storedHistoryCurrent(rows, "NEW", false)).toBe(false);
    expect(storedHistoryCurrent(rows, "A", true)).toBe(false);
    expect(storedHistoryCurrent([], "A", false)).toBe(false);
  });
  it("trusts the stored rows when Riot could not be asked", () => expect(storedHistoryCurrent(rows, undefined, false)).toBe(true));
});

describe("GET /v1/players/:riotId/matches from the store", () => {
  const setup = async (stored: string[], newest: string) => {
    const riot = fakeRiot(), store = seededStore(), acct = await riot.account("Test", "EUW", "europe"), day = SEASON.startSec * 1000 + 86_400_000;
    store.savePlayerGames(stored.map((id, i) => g(id, { puuid: acct.puuid, startedAt: day + i })));
    riot.matchIds = async (_p, _r, start) => (start === 0 ? [newest] : []);
    riot.match = async (id) => matchFixture(id);
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1" });
    return { app, riot };
  };
  const get = async (app: Awaited<ReturnType<typeof setup>>["app"], q = "") => (await app.inject({ method: "GET", url: `/v1/players/Test%23EUW/matches?${q}` })).json();

  it("serves a current store with a store cursor and no Riot id paging", async () => {
    const { app } = await setup(["EUW1_1", "EUW1_2", "EUW1_3"], "EUW1_3");
    const p1 = await get(app, "limit=2");
    expect(p1.items.map((m: { id: string }) => m.id)).toEqual(["EUW1_3", "EUW1_2"]);   // newest first
    expect(p1.nextCursor).toBe(STORE_CURSOR + 2);
    const p2 = await get(app, `limit=2&cursor=${p1.nextCursor}`);
    expect(p2.items.map((m: { id: string }) => m.id)).toEqual(["EUW1_1"]); expect(p2.nextCursor).toBeNull();
  });
  it("falls back to Riot when the newest game is not stored yet", async () => {
    const { app } = await setup(["EUW1_1"], "EUW1_9");
    const p = await get(app, "limit=1");
    expect(p.items.map((m: { id: string }) => m.id)).toEqual(["EUW1_9"]);
    expect(p.nextCursor).toBe(1);   // the old raw Riot cursor
  });
});
