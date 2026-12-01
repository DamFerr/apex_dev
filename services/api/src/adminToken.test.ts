import { describe, expect, it } from "vitest";
import { buildApp } from "./app";
import { fakeDD, fakeRiot, idleCollector, memoryCache, seededStore } from "./testkit";

const make = async (accessToken?: string, adminToken?: string) => {
  const riot = fakeRiot(), store = seededStore();
  return buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1", accessToken, adminToken });
};
const shared = { authorization: "Bearer s3cret", "x-apex": "1" };

describe("admin token (S.5c)", () => {
  it("is off by default: the shared token alone still starts/stops the collector", async () => {
    const app = await make("s3cret");
    expect((await app.inject({ method: "POST", url: "/v1/collector/stop", headers: shared })).statusCode).toBe(200);
  });
  it("with an admin token, the shared token alone can no longer start or stop (403)", async () => {
    const app = await make("s3cret", "adm1n");
    for (const cmd of ["start", "stop"]) {
      const r = await app.inject({ method: "POST", url: `/v1/collector/${cmd}`, headers: shared });
      expect(r.statusCode).toBe(403); expect(r.body).toMatch(/admin token/i);
    }
  });
  it("rejects a wrong or different-length admin token", async () => {
    const app = await make("s3cret", "adm1n");
    for (const bad of ["wrong", "adm1n-longer", ""]) expect((await app.inject({ method: "POST", url: "/v1/collector/stop", headers: { ...shared, "x-apex-admin": bad } })).statusCode).toBe(403);
  });
  it("accepts shared token + X-Apex + the right admin token", async () => {
    const app = await make("s3cret", "adm1n");
    for (const cmd of ["start", "stop"]) expect((await app.inject({ method: "POST", url: `/v1/collector/${cmd}`, headers: { ...shared, "x-apex-admin": "adm1n" } })).statusCode).toBe(200);
  });
  it("the admin token alone is not enough: the shared token is still checked first (401)", async () => {
    const app = await make("s3cret", "adm1n");
    expect((await app.inject({ method: "POST", url: "/v1/collector/stop", headers: { "x-apex": "1", "x-apex-admin": "adm1n" } })).statusCode).toBe(401);
  });
  it("collector status stays readable with the shared token only", async () => {
    const app = await make("s3cret", "adm1n");
    expect((await app.inject({ method: "GET", url: "/v1/collector", headers: { authorization: "Bearer s3cret" } })).statusCode).toBe(200);
  });
});
