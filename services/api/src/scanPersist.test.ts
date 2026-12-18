import { describe, expect, it, vi } from "vitest";
import { buildApp } from "./app";
import { fakeDD, fakeRiot, idleCollector, memoryCache, seededStore } from "./testkit";

/** U.3b1: the reference scans survive a restart (a second app on the same cache does not scan again) until their TTL ends. */
describe("persisted scan cache (U.3b1)", () => {
  it("answers the radar reference and the patch totals (Maps) from the cache after a restart", async () => {
    const store = seededStore(), riot = fakeRiot(), cache = memoryCache(), clock = { t: Date.now() };
    const radar = vi.spyOn(store, "radarTable"), totals = vi.spyOn(store, "matchesByPatch"), bans = vi.spyOn(store, "bansByPatch");
    const start = () => buildApp({ riot, cache, dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1", now: () => clock.t });
    const first = await start();
    const r1 = await first.inject({ method: "GET", url: "/v1/radar-reference" }), t1 = await first.inject({ method: "GET", url: "/v1/patch-trends?role=MID" });
    expect([r1.statusCode, t1.statusCode]).toEqual([200, 200]);
    const scans = [radar.mock.calls.length, totals.mock.calls.length, bans.mock.calls.length];
    expect(scans[0]).toBe(1);
    const second = await start();   // "restart": new app, empty memory, same kv cache
    clock.t += 60_000;
    const r2 = await second.inject({ method: "GET", url: "/v1/radar-reference" }), t2 = await second.inject({ method: "GET", url: "/v1/patch-trends?role=MID" });
    expect(r2.json()).toEqual(r1.json());
    expect(t2.json()).toEqual(t1.json());                                        // the Maps came back as Maps (same trends)
    expect([radar.mock.calls.length, totals.mock.calls.length, bans.mock.calls.length]).toEqual(scans);   // no new scan
    clock.t += 7 * 60 * 60_000;   // past the 6 h reference TTL
    const third = await start();
    await third.inject({ method: "GET", url: "/v1/radar-reference" });
    expect(radar.mock.calls.length).toBe(2);
  });
});
