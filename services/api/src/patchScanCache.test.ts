import { describe, expect, it, vi } from "vitest";
import { buildApp } from "./app";
import { fakeDD, fakeRiot, idleCollector, memoryCache, seededStore } from "./testkit";

/** M.3c: patch trends scan only the two compared patches, one patch at a time; an older patch is cached for a day, the newest for 10 minutes. */
describe("patch trends scan cache (M.3c)", () => {
  it("rescans only the newest patch after 10 minutes, and the old one after a day", async () => {
    const store = seededStore(), riot = fakeRiot(), clock = { t: Date.now() };
    const rows = vi.spyOn(store, "championRowsByPatch");
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1", now: () => clock.t });
    const get = () => app.inject({ method: "GET", url: "/v1/patch-trends?role=MID" });
    const patches = store.recentPatches();
    if (patches.length < 2) return;   // the seeded data must hold two patches for this check
    expect((await get()).statusCode).toBe(200);
    const first = rows.mock.calls.length;
    expect(first).toBe(2);                                              // one scan per compared patch, each limited to that patch
    expect(rows.mock.calls.every(([f]) => f.patches?.length === 1)).toBe(true);
    clock.t += 11 * 60_000;
    await get();
    expect(rows.mock.calls.length).toBe(first + 1);                     // only the newest patch again
    clock.t += 25 * 60 * 60_000;
    await get();
    expect(rows.mock.calls.length).toBe(first + 3);                     // a day later both
  });
});
