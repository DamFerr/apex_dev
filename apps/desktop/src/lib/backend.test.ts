import { describe, expect, it } from "vitest";
import { adminHeaders, authHeaders, defaultBackendUrl, LOCAL_BACKEND, checkBackend, isLocalBackend, normalizeBackendUrl, unreachableText } from "./backend";

const reply = (status: number, body: unknown = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;
/** Fake fetch: routes by path suffix, records the headers it saw. */
function fake(routes: Record<string, Response | "throw">, seen: Array<Record<string, string> | undefined> = []): typeof fetch {
  return (async (url: string, init?: { headers?: Record<string, string> }) => {
    seen.push(init?.headers);
    const hit = Object.entries(routes).find(([p]) => String(url).endsWith(p))?.[1];
    if (!hit || hit === "throw") throw new TypeError("Failed to fetch");
    return hit;
  }) as unknown as typeof fetch;
}

describe("backend helpers", () => {
  it("tells local from hosted addresses", () => {
    expect(isLocalBackend("http://127.0.0.1:8787")).toBe(true);
    expect(isLocalBackend("http://localhost:8787")).toBe(true);
    expect(isLocalBackend("http://[::1]:8787")).toBe(true);
    expect(isLocalBackend("https://apex.example.com")).toBe(false);
  });
  it("builds the admin header only with an admin token", () => {
    expect(adminHeaders("")).toEqual({}); expect(adminHeaders("  ")).toEqual({}); expect(adminHeaders(" a1 ")).toEqual({ "X-Apex-Admin": "a1" });
  });
  it("builds the bearer header only with a token", () => {
    expect(authHeaders("")).toEqual({});
    expect(authHeaders("  ")).toEqual({});
    expect(authHeaders(" abc ")).toEqual({ Authorization: "Bearer abc" });
  });
  it("words the unreachable error by location", () => {
    expect(unreachableText("http://127.0.0.1:8787")).toContain("pnpm api");
    expect(unreachableText("https://apex.example.com")).not.toContain("pnpm api");
  });
  it("normalises typed addresses", () => {
    expect(normalizeBackendUrl(" https://apex.example.com/ ")).toBe("https://apex.example.com");
    expect(normalizeBackendUrl("192.168.1.5:8787")).toBe("http://192.168.1.5:8787");
    expect(normalizeBackendUrl("")).toBeNull();
    expect(normalizeBackendUrl("ftp://x.y")).toBeNull();
  });
  it("test connection: ok, no key, wrong token, unreachable", async () => {
    const seen: Array<Record<string, string> | undefined> = [];
    expect(await checkBackend("b", "tok", fake({ "/health": reply(200, { ok: true, hasKey: true }), "/v1/collector": reply(200) }, seen))).toBe("ok");
    expect(seen[1]).toEqual({ Authorization: "Bearer tok" });
    expect(await checkBackend("b", "", fake({ "/health": reply(200, { ok: true, hasKey: false }), "/v1/collector": reply(200) }))).toBe("no-key");
    expect(await checkBackend("b", "bad", fake({ "/health": reply(200, { ok: true, hasKey: true }), "/v1/collector": reply(401) }))).toBe("wrong-token");
    expect(await checkBackend("b", "", fake({ "/health": "throw" }))).toBe("unreachable");
    expect(await checkBackend("b", "", fake({ "/health": reply(502) }))).toBe("unreachable");
  });
});

describe("defaultBackendUrl", () => {
  it("uses the configured hosted server, normalised", () => expect(defaultBackendUrl("https://apex.example.com/")).toBe("https://apex.example.com"));
  it("falls back to the local backend when unset or unusable", () => {
    for (const v of [undefined, "", "   ", "ftp://x", 5]) expect(defaultBackendUrl(v)).toBe(LOCAL_BACKEND);
  });
});
