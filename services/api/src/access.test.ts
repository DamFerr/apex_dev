import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { fakeDD, fakeRiot, idleCollector, memoryCache, seededStore } from "./testkit";

const make = async (accessToken?: string) => {
  const riot = fakeRiot(), store = seededStore();
  return buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1", accessToken });
};
const bearer = (t: string) => ({ authorization: `Bearer ${t}` });

describe("access token", () => {
  it("is off by default: everything works without a header (local use)", async () => {
    const app = await make();
    expect((await app.inject({ method: "GET", url: "/v1/collector" })).statusCode).toBe(200);
  });
  it("rejects requests without or with a wrong token (401)", async () => {
    const app = await make("s3cret-token");
    expect((await app.inject({ method: "GET", url: "/v1/collector" })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/v1/collector", headers: bearer("wrong") })).statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/v1/collector", headers: bearer("s3cret-token-longer") })).statusCode).toBe(401);
  });
  it("blocks collector start/stop without the token, even with the X-Apex header", async () => {
    const app = await make("s3cret-token");
    expect((await app.inject({ method: "POST", url: "/v1/collector/stop", headers: { "x-apex": "1" } })).statusCode).toBe(401);
  });
  it("accepts the right token", async () => {
    const app = await make("s3cret-token");
    expect((await app.inject({ method: "GET", url: "/v1/collector", headers: bearer("s3cret-token") })).statusCode).toBe(200);
  });
  it("keeps /health open and lets CORS preflights through", async () => {
    const app = await make("s3cret-token");
    expect((await app.inject({ method: "GET", url: "/health" })).json()).toEqual({ ok: true, hasKey: true });
    const pre = await app.inject({ method: "OPTIONS", url: "/v1/collector", headers: { origin: "tauri://localhost", "access-control-request-method": "GET", "access-control-request-headers": "authorization" } });
    expect(pre.statusCode).toBeLessThan(300);
  });
});
