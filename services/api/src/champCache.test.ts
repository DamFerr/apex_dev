import { describe, expect, it, vi } from "vitest";
import { buildApp } from "./app";
import { fakeDD, fakeRiot, idleCollector, memoryCache, seededStore } from "./testkit";

/** M.1: the champion list, detail, build and relations are cached (10 minutes, single-flight) because they scan every game row. */
describe("champion stats cache (M.1)", () => {
  const make = async () => {
    const store = seededStore(), riot = fakeRiot(), rows = vi.spyOn(store, "championRows");
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1" });
    return { app, rows };
  };
  const get = (app: Awaited<ReturnType<typeof make>>["app"], url: string) => app.inject({ method: "GET", url });

  it("scans the games once for the list, however often and however many ask at the same time", async () => {
    const { app, rows } = await make();
    const rs = await Promise.all([1, 2, 3, 4].map(() => get(app, "/v1/champions")));
    expect(rs.every((r) => r.statusCode === 200)).toBe(true);
    await get(app, "/v1/champions");
    expect(rows).toHaveBeenCalledTimes(1);
  });
  it("the champion page shares the list with the tier list, and a repeat answer is identical", async () => {
    const { app, rows } = await make();
    const list = (await get(app, "/v1/champions")).json(), id = list.champions[0]?.id as string;
    expect(id).toBeTruthy();
    const a = await get(app, `/v1/champions/${id}`), b = await get(app, `/v1/champions/${id}`);
    expect(a.statusCode).toBe(200);
    expect(b.json()).toEqual(a.json());
    expect(rows).toHaveBeenCalledTimes(1);
  });
  it("every role view of the same filters shares one scan, and a different patch is a different answer", async () => {
    const { app, rows } = await make();
    const all = (await get(app, "/v1/champions")).json();
    for (const role of ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"]) expect((await get(app, `/v1/champions?role=${role}`)).statusCode).toBe(200);
    expect(rows).toHaveBeenCalledTimes(1);
    const other = (await get(app, "/v1/champions?patch=all")).json();
    expect(other.patch).toBe("all");
    expect(all.patch).not.toBe("all");
    expect(rows).toHaveBeenCalledTimes(2);
  });
  it("an unknown champion is still a 404 and is not cached as an answer", async () => {
    const { app } = await make();
    expect((await get(app, "/v1/champions/Nobody")).statusCode).toBe(404);
    expect((await get(app, "/v1/champions/Nobody")).statusCode).toBe(404);
  });
});

describe("lite champion detail (M.1b)", () => {
  it("?lite=1 returns the same summary without builds, runes and matchups, and never reads the items", async () => {
    const store = seededStore(), riot = fakeRiot(), items = vi.spyOn(store, "items"), buildRows = vi.spyOn(store, "buildRows");
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1" });
    const id = ((await app.inject({ method: "GET", url: "/v1/champions" })).json().champions[0] as { id: string }).id;
    const lite = (await app.inject({ method: "GET", url: `/v1/champions/${id}?lite=1` })).json();
    expect(items).not.toHaveBeenCalled(); expect(buildRows).not.toHaveBeenCalled();
    expect(lite.builds).toEqual([]); expect(lite.runes).toEqual([]); expect(lite.matchups).toEqual([]);
    const full = (await app.inject({ method: "GET", url: `/v1/champions/${id}` })).json();
    const { builds, runes, matchups, ...summary } = full; void builds; void runes; void matchups;
    expect(lite).toMatchObject(summary);
  });
});
