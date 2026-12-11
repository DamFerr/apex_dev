import { describe, expect, it, vi } from "vitest";
import { buildApp } from "./app";
import { fakeDD, fakeRiot, idleCollector, memoryCache, diverseStore } from "./testkit";

/** M.6: opening champions must not rerun the all-champion scan (15 to 34 s on the real database, and it blocks every request). */
describe("champion page scan reuse (M.6)", () => {
  const setup = async () => {
    const store = diverseStore(), riot = fakeRiot(), clock = { t: Date.now() };
    const rows = vi.spyOn(store, "championRows"), bans = vi.spyOn(store, "bansByPatch");
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1", now: () => clock.t });
    const get = async (url: string) => expect((await app.inject({ method: "GET", url })).statusCode).toBe(200);
    const [a, b] = [...new Set(store.championRows({ patches: store.recentPatches() }).map((r) => r.champion))];
    rows.mockClear();
    return { rows, bans, clock, get, a: a!, b: b! };
  };

  it("relations and lengths of any champion share one scan", async () => {
    const { rows, get, a, b } = await setup();
    for (const id of [a, b]) for (const part of ["relations", "lengths"]) await get(`/v1/champions/${id}/${part}?patch=all`);
    expect(rows.mock.calls.length).toBe(1);
  });

  it("counts patch bans once for all champions", async () => {
    const { bans, get, a, b } = await setup();
    await get(`/v1/champions/${a}/patches`);
    await get(`/v1/champions/${b}/patches`);
    expect(bans.mock.calls.length).toBe(1);
  });

  it("keeps an all-patches scan for 6 hours", async () => {
    const { rows, clock, get, a } = await setup();
    await get(`/v1/champions/${a}/lengths?patch=all`);
    clock.t += 11 * 60_000;
    await get(`/v1/champions/${a}/lengths?patch=all`);
    expect(rows.mock.calls.length).toBe(1);
    clock.t += 6 * 60 * 60_000;
    await get(`/v1/champions/${a}/lengths?patch=all`);
    expect(rows.mock.calls.length).toBe(2);
  });

  it("keeps the all-patches draft stats for 6 hours too", async () => {
    const store = diverseStore(), riot = fakeRiot(), clock = { t: Date.now() }, draft = vi.spyOn(store, "draftStats");
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1", now: () => clock.t });
    const get = () => app.inject({ method: "GET", url: "/v1/draft/data?patch=all" });
    expect((await get()).statusCode).toBe(200);
    clock.t += 11 * 60_000;
    await get();
    expect(draft.mock.calls.length).toBe(1);
  });
});
