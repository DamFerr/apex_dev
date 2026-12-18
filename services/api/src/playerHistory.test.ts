import { DatabaseSync } from "./sqlite";
import { describe, expect, it } from "vitest";
import { makeStore } from "./store";
import { makeHistorySync, SEASON, storedHistoryCurrent, syncPlayerHistory, toPlayerGame, type PlayerGame, type SyncDeps } from "./playerHistory";
import { matchFixture, fakeDD, fakeRiot, idleCollector, memoryCache, seededStore } from "./testkit";
import { buildApp } from "./app";

const ME = "me-puuid";
const game = (matchId: string, startedAt: number): PlayerGame => ({ puuid: ME, matchId, startedAt, queue: 420, champion: "Ahri", role: "MID", win: true, kills: 5, deaths: 2, assists: 7, cs: 200, damage: 20000, seconds: 1800, kpOwn: 12, kpTeam: 20 });

describe("toPlayerGame", () => {
  it("reads the player's own row; null when the player is not in the match", () => {
    const m = matchFixture("EUW1_1"); m.info.participants[0].puuid = ME;
    const g = toPlayerGame(m, ME)!;
    expect(g.matchId).toBe("EUW1_1"); expect(g.puuid).toBe(ME); expect(g.startedAt).toBe(m.info.gameCreation);
    expect(toPlayerGame(m, "someone-else")).toBeNull();
  });
});

describe("stored player games", () => {
  it("saves once per match, reports the newest and returns them newest first", () => {
    const s = makeStore(new DatabaseSync(":memory:"));
    expect(s.newestPlayerGame(ME)).toBeNull();
    expect(s.savePlayerGames([game("A", 1000), game("B", 3000)])).toBe(2);
    expect(s.savePlayerGames([game("B", 3000), game("C", 2000)])).toBe(1);   // B is already there
    expect(s.newestPlayerGame(ME)).toBe(3000);
    expect(s.playerGames(ME).map((g) => g.matchId)).toEqual(["B", "C", "A"]);
    expect(s.playerGames(ME, 2000).map((g) => g.matchId)).toEqual(["B", "C"]);
    expect(s.playerGames(ME)[0].win).toBe(true);
    expect(s.playerGames("nobody")).toEqual([]);
  });
});

describe("syncPlayerHistory", () => {
  /** A fake Riot: 250 games, id N started at N seconds, newest first; honours `sinceSec`. `flag` is the stored "complete" flag (null = no flag, like a legacy player). */
  const world = (stored: PlayerGame[] = [], flag: boolean | null = null) => {
    const all = Array.from({ length: 250 }, (_, i) => 250 - i), saved: PlayerGame[] = [...stored], asked: { start: number; sinceSec: number }[] = [], loaded: string[] = [], state = { flag };
    const deps: SyncDeps = {
      ids: async (start, count, sinceSec) => { asked.push({ start, sinceSec }); return all.filter((n) => n >= sinceSec).slice(start, start + count).map(String); },
      load: async (id) => { loaded.push(id); const m = matchFixture(id); m.info.participants[0].puuid = ME; m.info.gameCreation = Number(id) * 1000; return m; },
      newest: () => saved.reduce<number | null>((t, g) => (t === null || g.startedAt > t ? g.startedAt : t), null),
      save: (rows) => { saved.push(...rows); }, seasonStartSec: 1,
      complete: () => state.flag ?? saved.length > 0, setComplete: (f) => { state.flag = f; }, stored: () => new Set(saved.map((g) => g.matchId)),
    };
    return { deps, saved, asked, loaded, state };
  };

  it("first run reads every id of the season, loads NEWEST first and ends complete", async () => {
    const w = world(), seen: number[] = [];
    expect(await syncPlayerHistory(ME, w.deps, (p) => seen.push(p.done))).toBe(250);
    expect(w.saved).toHaveLength(250);
    expect(w.loaded[0]).toBe("250"); expect(w.loaded.at(-1)).toBe("1");
    expect(w.asked.map((a) => a.start)).toEqual([0, 100, 200]);
    expect(seen.at(-1)).toBe(250); expect(w.state.flag).toBe(true);
  });

  it("the first chunk is the newest games, and a run that stops leaves the player not complete", async () => {
    const w = world(); let calls = 0; const load = w.deps.load;
    w.deps.load = async (id) => { if (++calls > 30) throw new Error("Riot down"); return load(id); };
    await expect(syncPlayerHistory(ME, w.deps)).rejects.toThrow("Riot down");
    expect(w.saved).toHaveLength(30);
    expect(Math.min(...w.saved.map((g) => g.startedAt))).toBe(221_000);   // games 250 down to 221, the newest ones
    expect(w.state.flag).toBe(false);
  });

  it("an interrupted run fills the gap on the next run: reads every id again, skips stored games, never skips older ones", async () => {
    const w = world(); let calls = 0; const load = w.deps.load;
    w.deps.load = async (id) => { if (++calls > 30) throw new Error("Riot down"); return load(id); };
    await expect(syncPlayerHistory(ME, w.deps)).rejects.toThrow("Riot down");
    w.deps.load = load; w.loaded.length = 0; w.asked.length = 0;
    expect(await syncPlayerHistory(ME, w.deps)).toBe(220);
    expect(w.asked[0].sinceSec).toBe(1);                      // whole season again, the stored ones are skipped
    expect(w.loaded).toHaveLength(220); expect(new Set(w.saved.map((g) => g.matchId)).size).toBe(250);
    expect(w.state.flag).toBe(true);
  });

  it("a complete player only asks for games after the newest stored one (newest first), and one new game costs one id call", async () => {
    const w = world(Array.from({ length: 240 }, (_, i) => game(String(i + 1), (i + 1) * 1000)), true);
    expect(await syncPlayerHistory(ME, w.deps)).toBe(10);
    expect(w.asked).toEqual([{ start: 0, sinceSec: 241 }]);
    expect(w.loaded[0]).toBe("250"); expect(w.loaded).toHaveLength(10);
    expect(w.state.flag).toBe(true);
  });

  it("a player stored before the flag existed (no flag, rows present) counts as complete", async () => {
    const w = world(Array.from({ length: 249 }, (_, i) => game(String(i + 1), (i + 1) * 1000)), null);
    expect(await syncPlayerHistory(ME, w.deps)).toBe(1);
    expect(w.asked).toEqual([{ start: 0, sinceSec: 250 }]);
  });

  it("a new game that arrives while the run is interrupted is not lost behind a newer stored game", async () => {
    const w = world(Array.from({ length: 230 }, (_, i) => game(String(i + 1), (i + 1) * 1000)), true);   // 20 new games: 231..250
    let calls = 0; const load = w.deps.load;
    w.deps.load = async (id) => { if (++calls > 10) throw new Error("Riot down"); return load(id); };
    await expect(syncPlayerHistory(ME, w.deps)).rejects.toThrow("Riot down");   // 250..241 stored, 231..240 missing, newest is now 250
    w.deps.load = load;
    await syncPlayerHistory(ME, w.deps);
    expect(new Set(w.saved.map((g) => g.matchId)).size).toBe(250);
  });
});

describe("stored player history flag (U.4a)", () => {
  it("no rows: not complete; legacy rows without a flag: complete; the flag wins once set", () => {
    const s = makeStore(new DatabaseSync(":memory:"));
    expect(s.playerSyncComplete(ME)).toBe(false);
    s.savePlayerGames([game("A", 1000)]);
    expect(s.playerSyncComplete(ME)).toBe(true);
    s.setPlayerSyncComplete(ME, false); expect(s.playerSyncComplete(ME)).toBe(false);
    s.setPlayerSyncComplete(ME, true); expect(s.playerSyncComplete(ME)).toBe(true);
  });
  it("stored rows answer a history request only when complete", () => {
    const rows = [game("A", 1000)];
    expect(storedHistoryCurrent(rows, "A", false, true)).toBe(true);
    expect(storedHistoryCurrent(rows, "A", false, false)).toBe(false);
    expect(storedHistoryCurrent(rows, "A", true, true)).toBe(false);
  });
});

describe("makeHistorySync", () => {
  it("runs once at a time per player and reports progress and errors", async () => {
    let runs = 0, release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const h = makeHistorySync(async (_p, onProgress) => { runs++; onProgress({ running: true, done: 5, total: 10 }); await gate; });
    h.start("a"); h.start("a");
    expect(runs).toBe(1); expect(h.status("a")).toMatchObject({ running: true, done: 5, total: 10 });
    release(); await gate; await Promise.resolve(); await Promise.resolve();
    expect(h.status("a").running).toBe(false);
    const bad = makeHistorySync(async () => { throw new Error("nope"); });
    bad.start("b"); await new Promise((r) => setTimeout(r, 0));
    expect(bad.status("b")).toMatchObject({ running: false, error: "nope" });
    // a finished sync rests before the next one starts
    let t = 0, runs2 = 0; const r = makeHistorySync(async () => { runs2++; }, () => t, 60_000);
    r.start("c"); await Promise.resolve(); await Promise.resolve(); r.start("c"); expect(runs2).toBe(1);
    t = 61_000; r.start("c"); expect(runs2).toBe(2);
    expect(h.status("unknown")).toEqual({ running: false, done: 0, total: 0 });
  });
});

describe("makeHistorySync priority (U.4b)", () => {
  it("a viewed profile runs at normal priority, a background start at low", async () => {
    const seen: boolean[] = [];
    const h = makeHistorySync(async (_p, _o, low) => { seen.push(low); });
    h.start("a"); h.start("b", true);
    expect(seen).toEqual([false, true]);
  });
});

describe("GET /v1/players/:riotId/history", () => {
  it("starts the sync, stores the season's games (normal priority, from the season start) and reports progress", async () => {
    const riot = fakeRiot(), store = seededStore(), asked: { low?: boolean; since?: number }[] = [];
    const acct = await riot.account("Test", "EUW", "europe");
    riot.matchIds = async (_p, _r, start, c, _q, low, since) => { if (c === 100) asked.push({ low, since }); return start === 0 ? ["EUW1_1", "EUW1_2"] : []; };
    riot.match = async (id) => { const m = matchFixture(id); m.info.participants[0].puuid = acct.puuid; m.info.gameCreation = (SEASON.startSec + 86_400) * 1000; return m; };
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1" });
    const first = await app.inject({ method: "GET", url: "/v1/players/Test%23EUW/history" });
    expect(first.statusCode).toBe(200); expect(first.json()).toMatchObject({ season: 2026, sync: { running: true } });
    await new Promise((r) => setTimeout(r, 50));
    const again = (await app.inject({ method: "GET", url: "/v1/players/Test%23EUW/history" })).json();
    expect(again.stored).toBe(2); expect(again.sync).toMatchObject({ running: false, done: 2, total: 2 });
    expect(asked[0].low).toBe(false); expect(asked[0].since).toBe(SEASON.startSec);
  });
});

describe("viewed profile holds the collector (U.4b)", () => {
  it("holds the collector while the profile syncs and releases it when the sync ends", async () => {
    const riot = fakeRiot(), store = seededStore(), collector = idleCollector(riot, store);
    const acct = await riot.account("Test", "EUW", "europe");
    let open!: () => void; const gate = new Promise<void>((r) => { open = r; });
    riot.matchIds = async (_p, _r, start) => { await gate; return start === 0 ? ["EUW1_1"] : []; };
    riot.match = async (id) => { const m = matchFixture(id); m.info.participants[0].puuid = acct.puuid; m.info.gameCreation = (SEASON.startSec + 86_400) * 1000; return m; };
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector, defaultPlatform: "euw1" });
    await app.inject({ method: "GET", url: "/v1/players/Test%23EUW/history" });
    expect(collector.held).toBe(true);
    open(); await new Promise((r) => setTimeout(r, 50));
    expect(collector.held).toBe(false);
  });
});

