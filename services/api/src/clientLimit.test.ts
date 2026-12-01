import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { ClientLimiter } from "./clientLimit";
import { fakeDD, fakeRiot, idleCollector, memoryCache, seededStore } from "./testkit";

describe("ClientLimiter", () => {
  it("allows up to the limit, then blocks with a retry time", () => {
    let t = 0; const l = new ClientLimiter(3, 60_000, () => t);
    expect([l.take("a").remaining, l.take("a").remaining, l.take("a").remaining]).toEqual([2, 1, 0]);
    const r = l.take("a");
    expect(r.ok).toBe(false); expect(r.retryAfterSec).toBe(60);
  });
  it("keeps clients apart and frees the slot when the window passes", () => {
    let t = 0; const l = new ClientLimiter(1, 1000, () => t);
    expect(l.take("a").ok).toBe(true); expect(l.take("a").ok).toBe(false); expect(l.take("b").ok).toBe(true);
    t = 1000; expect(l.take("a").ok).toBe(true);
  });
  it("does not count blocked requests (waiting clears the block)", () => {
    let t = 0; const l = new ClientLimiter(1, 1000, () => t);
    l.take("a"); for (let i = 0; i < 50; i++) l.take("a");
    t = 1000; expect(l.take("a").ok).toBe(true);
  });
  it("caps memory: too many idle-looking clients are dropped", () => {
    let t = 0; const l = new ClientLimiter(5, 1000, () => t, 3);
    for (const k of ["a", "b", "c", "d"]) l.take(k);
    expect(l.take("e").ok).toBe(true);
  });
});

const make = async (clientRatePerMin?: number, accessToken?: string) => {
  const riot = fakeRiot(), store = seededStore();
  return buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1", clientRatePerMin, accessToken });
};

describe("per-client limit in the API", () => {
  it("is off by default", async () => {
    const app = await make();
    for (let i = 0; i < 5; i++) expect((await app.inject({ method: "GET", url: "/v1/collector" })).statusCode).toBe(200);
  });
  it("answers 429 with Retry-After once a client is over the limit", async () => {
    const app = await make(2);
    const get = () => app.inject({ method: "GET", url: "/v1/collector", remoteAddress: "10.0.0.1" });
    expect((await get()).statusCode).toBe(200); expect((await get()).statusCode).toBe(200);
    const r = await get();
    expect(r.statusCode).toBe(429); expect(Number(r.headers["retry-after"])).toBeGreaterThan(0);
    expect((await app.inject({ method: "GET", url: "/v1/collector", remoteAddress: "10.0.0.2" })).statusCode).toBe(200); // another client is unaffected
  });
  it("never limits /health or CORS preflights", async () => {
    const app = await make(1);
    for (let i = 0; i < 4; i++) expect((await app.inject({ method: "GET", url: "/health" })).statusCode).toBe(200);
    for (let i = 0; i < 4; i++) expect((await app.inject({ method: "OPTIONS", url: "/v1/collector", headers: { origin: "tauri://localhost", "access-control-request-method": "GET" } })).statusCode).toBeLessThan(300);
  });
  it("also counts requests with a wrong token, so the token cannot be guessed at full speed", async () => {
    const app = await make(2, "s3cret-token");
    const bad = () => app.inject({ method: "GET", url: "/v1/collector", headers: { authorization: "Bearer nope" } });
    expect((await bad()).statusCode).toBe(401); expect((await bad()).statusCode).toBe(401);
    expect((await bad()).statusCode).toBe(429);
  });
});
