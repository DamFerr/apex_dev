import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { fakeDD, fakeRiot, idleCollector, matchFixture, memoryCache, participant, seededStore } from "./testkit";

// seededStore: Ahri plays TOP for blue, 40 games / 26 wins (euw1, 26.22). Added here: 10 games with Ahri MID that she loses.
function twoRoleStore() {
  const store = seededStore();
  for (let n = 0; n < 10; n++) {
    const m = matchFixture(`MID_${n}`, {}, false);
    m.info.participants[0] = participant(0, { teamPosition: "MIDDLE", win: false });
    store.saveMatch(m, "EMERALD", "euw1");
  }
  return store;
}
async function get(url: string) {
  const store = twoRoleStore(), riot = fakeRiot();
  const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1" });
  return app.inject({ method: "GET", url });
}

describe("GET /v1/champions/:id with a role", () => {
  it("counts all roles together without a role", async () => {
    const j = (await get("/v1/champions/Ahri?patch=all")).json();
    expect(j).toMatchObject({ games: 50, wins: 26 });
    expect(j.roles).toEqual(["TOP", "MID"]);
  });
  it("counts only that role's games and wins with a role, and still lists every role", async () => {
    const top = (await get("/v1/champions/Ahri?patch=all&role=TOP")).json(), mid = (await get("/v1/champions/Ahri?patch=all&role=MID")).json();
    expect(top).toMatchObject({ games: 40, wins: 26 });
    expect(mid).toMatchObject({ games: 10, wins: 0 });
    expect(mid.roles).toEqual(["TOP", "MID"]);
    expect(mid.totalGames).toBe(top.totalGames); // the pick rate denominator is every collected game, like the tier list
  });
  it("answers 404 for a role the champion does not play", async () => {
    expect((await get("/v1/champions/Ahri?patch=all&role=SUPPORT")).statusCode).toBe(404);
  });
});
