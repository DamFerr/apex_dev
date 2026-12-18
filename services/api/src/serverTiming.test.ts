import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { fakeDD, fakeRiot, idleCollector, memoryCache, seededStore } from "./testkit";

describe("U.3 Server-Timing header", () => {
  it("every answer says how long its handler ran, so slow routes can be read off DevTools", async () => {
    const riot = fakeRiot(), store = seededStore();
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1" });
    for (const url of ["/health", "/v1/players/Test%20Player%23EUW"]) {
      const r = await app.inject({ method: "GET", url });
      expect(r.headers["server-timing"], url).toMatch(/^handler;dur=\d+(\.\d)?$/);
    }
  });
});
