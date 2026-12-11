import { describe, expect, it, vi } from "vitest";
import { buildApp } from "./app";
import { fakeDD, fakeRiot, idleCollector, memoryCache, seededStore } from "./testkit";

/** M.4: the profile radar and the recap compare against averages that scan every game row, so those are kept for 6 hours (M.3b; each scan blocks the server). */
describe("reference averages cache (M.4)", () => {
  const make = async (clock: { t: number }) => {
    const store = seededStore(), riot = fakeRiot();
    const radar = vi.spyOn(store, "radarTable"), averages = vi.spyOn(store, "averages");
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1", now: () => clock.t });
    return { get: (url: string) => app.inject({ method: "GET", url }), radar, averages };
  };

  it("scans for the radar references once for ALL roles and ranks, and again after 6 hours", async () => {
    const clock = { t: Date.now() }, { get, radar } = await make(clock);
    const first = await get("/v1/players/Test%23EUW/radar"), calls = radar.mock.calls.length;
    expect(first.statusCode).toBe(200);
    expect(calls).toBe(1);   // M.3d: one grouped scan, not one per role and rank
    expect((await get("/v1/players/Test%23EUW/radar")).json()).toEqual(first.json());
    expect(radar.mock.calls.length).toBe(calls);
    clock.t += 11 * 60_000;   // still cached after the old 10 minute limit
    await get("/v1/players/Test%23EUW/radar");
    expect(radar.mock.calls.length).toBe(calls);
    clock.t += 6 * 60 * 60_000;
    await get("/v1/players/Test%23EUW/radar");
    expect(radar.mock.calls.length).toBe(2);
  });

  it("computes the recap baseline once", async () => {
    const { get, averages } = await make({ t: Date.now() });
    const first = await get("/v1/players/Test%23EUW/recap"), calls = averages.mock.calls.length;
    expect(first.statusCode).toBe(200);
    expect(calls).toBeGreaterThan(0);
    expect((await get("/v1/players/Test%23EUW/recap")).json()).toEqual(first.json());
    expect(averages.mock.calls.length).toBe(calls);
  });
});
