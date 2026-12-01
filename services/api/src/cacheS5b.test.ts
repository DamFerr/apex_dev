import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { DatabaseSync } from "./sqlite";
import { makeCache } from "./db";
import { HttpError } from "./riot";
import { fakeDD, fakeRiot, idleCollector, memoryCache, seededStore } from "./testkit";

const make = async (riot = fakeRiot(), now?: () => number) => {
  const store = seededStore();
  return { riot, app: await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1", now }) };
};

describe("S.5b single-flight", () => {
  it("identical requests that overlap cost Riot ONE call", async () => {
    const { riot, app } = await make();
    const slow = riot.apexLeague; riot.apexLeague = async (...a) => { await new Promise((r) => setTimeout(r, 30)); return slow(...a); };
    const rs = await Promise.all(Array.from({ length: 8 }, () => app.inject({ method: "GET", url: "/v1/ladder/euw1/cutoffs" })));
    expect(rs.every((r) => r.statusCode === 200)).toBe(true);
    expect(riot.calls.apexLeague).toBe(3); // master + grandmaster + challenger, once, not 8 times
    expect(new Set(rs.map((r) => r.body)).size).toBe(1);
  });
  it("a failed shared call fails every waiter, and the next request tries again", async () => {
    const { riot, app } = await make();
    let fail = true; const ok = riot.apexLeague;
    riot.apexLeague = async (...a) => { await new Promise((r) => setTimeout(r, 10)); if (fail) throw new HttpError(502, "boom"); return ok(...a); };
    const bad = await Promise.all([1, 2, 3].map(() => app.inject({ method: "GET", url: "/v1/ladder/euw1/cutoffs" })));
    expect(bad.map((r) => r.statusCode)).toEqual([502, 502, 502]);
    fail = false; expect((await app.inject({ method: "GET", url: "/v1/ladder/euw1/cutoffs" })).statusCode).toBe(200);
  });
});

describe("S.5b unknown Riot ID", () => {
  it("is remembered for 5 minutes, then asked again", async () => {
    let t = 1_000_000; const { riot, app } = await make(undefined, () => t);
    let calls = 0; riot.account = async () => { calls++; throw new HttpError(404, "Not found on Riot's servers"); };
    const get = () => app.inject({ method: "GET", url: "/v1/players/Nobody%23EUW" });
    expect((await get()).statusCode).toBe(404); expect((await get()).statusCode).toBe(404);
    expect(calls).toBe(1);
    t += 5 * 60_000 + 1; expect((await get()).statusCode).toBe(404);
    expect(calls).toBe(2);
  });
  it("does not remember other failures (a Riot outage must not stick)", async () => {
    const { riot, app } = await make();
    let calls = 0; riot.account = async () => { calls++; throw new HttpError(503, "down"); };
    await app.inject({ method: "GET", url: "/v1/players/Test%23EUW" }); await app.inject({ method: "GET", url: "/v1/players/Test%23EUW" });
    expect(calls).toBe(2);
  });
  it("is not listed in the player search (different key prefix)", async () => {
    const { riot, app } = await make();
    riot.account = async () => { throw new HttpError(404, "Not found on Riot's servers"); };
    await app.inject({ method: "GET", url: "/v1/players/Ghost%23EUW" });
    expect((await app.inject({ method: "GET", url: "/v1/players?q=Ghost" })).json()).toEqual([]);
  });
});

describe("S.5b ?fresh=1 floor", () => {
  it("repeating fresh=1 within 30 s does not call Riot again; after 30 s it does", async () => {
    let t = 1_000_000; const { riot, app } = await make(undefined, () => t);
    const url = "/v1/players/Test%23EUW/lp-history?fresh=1";
    await app.inject({ method: "GET", url }); const first = riot.calls.league;
    t += 10_000; await app.inject({ method: "GET", url }); expect(riot.calls.league).toBe(first);
    t += 25_000; await app.inject({ method: "GET", url }); expect(riot.calls.league).toBe(first + 1);
  });
});

describe("S.5b cache cleanup", () => {
  it("removes old entries but keeps the remembered player names", () => {
    const c = makeCache(new DatabaseSync(":memory:")), DAY = 86_400_000, now = 100 * DAY;
    c.set("match:old", "{}", now - 8 * DAY); c.set("ids:new", "[]", now - DAY);
    c.set("acct:abc#euw", "{}", now - 30 * DAY); c.set("acctp:p1", "\"A#B\"", now - 30 * DAY); c.set("acctmiss:x#y", "m", now - 9 * DAY);
    expect(c.prune!(7 * DAY, now, ["acct:", "acctp:"])).toBe(2);
    expect(c.get("match:old")).toBeUndefined(); expect(c.get("acctmiss:x#y")).toBeUndefined();
    expect(c.get("ids:new")).toBeDefined(); expect(c.get("acct:abc#euw")).toBeDefined(); expect(c.get("acctp:p1")).toBeDefined();
  });
});
