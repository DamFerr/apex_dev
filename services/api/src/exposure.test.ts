import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { exposureProblem, type ExposureCfg } from "./exposure";
import { fakeDD, fakeRiot, idleCollector, memoryCache, seededStore } from "./testkit";

const cfg = (o: Partial<ExposureCfg> = {}): ExposureCfg => ({ host: "0.0.0.0", accessToken: "", adminToken: "", clientRatePerMin: 0, open: false, ...o });

describe("exposureProblem (S.5d)", () => {
  it("local host is always fine, even without any token", () => { expect(exposureProblem(cfg({ host: "127.0.0.1" }))).toBeNull(); expect(exposureProblem(cfg({ host: "::1" }))).toBeNull(); });
  it("a public host with the shared token is fine (private mode)", () => { expect(exposureProblem(cfg({ accessToken: "t" }))).toBeNull(); });
  it("a public host without a token and without APEX_OPEN refuses", () => { expect(exposureProblem(cfg())).toMatch(/APEX_ACCESS_TOKEN is empty/); });
  it("open mode needs the per-client limit AND the admin token", () => {
    expect(exposureProblem(cfg({ open: true }))).toMatch(/CLIENT_RATE_PER_MIN.*and APEX_ADMIN_TOKEN/);
    expect(exposureProblem(cfg({ open: true, adminToken: "a" }))).toMatch(/CLIENT_RATE_PER_MIN/);
    expect(exposureProblem(cfg({ open: true, clientRatePerMin: 600 }))).toMatch(/APEX_ADMIN_TOKEN/);
  });
  it("open mode with both is allowed", () => { expect(exposureProblem(cfg({ open: true, adminToken: "a", clientRatePerMin: 600 }))).toBeNull(); });
});

describe("open mode in the API", () => {
  const make = async () => { const riot = fakeRiot(), store = seededStore(); return buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1", adminToken: "adm1n", clientRatePerMin: 2 }); };
  it("serves without a token, limits per client, and still protects start/stop", async () => {
    const app = await make();
    expect((await app.inject({ method: "GET", url: "/v1/collector" })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: "/v1/collector/stop", headers: { "x-apex": "1" } })).statusCode).toBe(403);
    expect((await app.inject({ method: "GET", url: "/v1/collector" })).statusCode).toBe(429);
  });
});
