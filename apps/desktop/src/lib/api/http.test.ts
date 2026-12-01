import { afterEach, describe, expect, it, vi } from "vitest";
import { createHttpApi } from "./http";

const radar = { role: null, games: 0, low: true, axes: [], overall: null, best: null, worst: null, reference: null };

/** Runs `call` against a stubbed fetch and returns the URL it asked for. */
async function urlOf(call: (api: ReturnType<typeof createHttpApi>) => Promise<unknown>): Promise<string> {
  let url = "";
  vi.stubGlobal("fetch", async (u: string) => { url = u; return { ok: true, json: async () => radar }; });
  await call(createHttpApi(() => "http://127.0.0.1:8787"));
  return url;
}

afterEach(() => vi.unstubAllGlobals());

describe("getRadar", () => {
  it("sends no params for the defaults (all queues, most played role)", async () =>
    expect(await urlOf((a) => a.getRadar("Faker#KR1"))).toBe("http://127.0.0.1:8787/v1/players/Faker%23KR1/radar?"));
  it("treats queue \"all\" as no queue param", async () =>
    expect(await urlOf((a) => a.getRadar("Faker#KR1", "all"))).toBe("http://127.0.0.1:8787/v1/players/Faker%23KR1/radar?"));
  it("sends queue and role when given", async () =>
    expect(await urlOf((a) => a.getRadar("Faker#KR1", "solo", "MID"))).toBe("http://127.0.0.1:8787/v1/players/Faker%23KR1/radar?queue=solo&role=MID"));
  it("returns the backend body unchanged", async () => {
    vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => radar }));
    expect(await createHttpApi(() => "b").getRadar("A#1")).toEqual(radar);
  });
});

describe("getCutoffs", () => {
  it("asks the ladder cut-offs route of the platform", async () =>
    expect(await urlOf((a) => a.getCutoffs("euw1"))).toBe("http://127.0.0.1:8787/v1/ladder/euw1/cutoffs?"));
});

describe("getLadder", () => {
  it("sends no params for the defaults", async () =>
    expect(await urlOf((a) => a.getLadder("euw1"))).toBe("http://127.0.0.1:8787/v1/ladder/euw1?"));
  it("sends queue, tiers, offset and limit when given (offset 0 is left out)", async () => {
    expect(await urlOf((a) => a.getLadder("na1", { queue: "flex", tiers: ["CHALLENGER", "MASTER"], offset: 50, limit: 25 }))).toBe("http://127.0.0.1:8787/v1/ladder/na1?queue=flex&tier=CHALLENGER%2CMASTER&offset=50&limit=25");
    expect(await urlOf((a) => a.getLadder("kr", { queue: "solo", tiers: [], offset: 0 }))).toBe("http://127.0.0.1:8787/v1/ladder/kr?queue=solo");
  });
});

describe("getLadderPlayer", () => {
  it("asks the row route with the puuid encoded", async () =>
    expect(await urlOf((a) => a.getLadderPlayer("euw1", "ab-_c"))).toBe("http://127.0.0.1:8787/v1/ladder/euw1/players/ab-_c?"));
});

describe("access token (S.2)", () => {
  it("sends Authorization: Bearer when a token is set, no header otherwise", async () => {
    const seen: unknown[] = [];
    vi.stubGlobal("fetch", async (_u: string, init?: { headers?: unknown }) => { seen.push(init?.headers); return { ok: true, json: async () => radar }; });
    await createHttpApi(() => "b", () => "tok").getRadar("A#1");
    await createHttpApi(() => "b").getRadar("A#1");
    expect(seen).toEqual([{ Authorization: "Bearer tok" }, {}]);
  });
  it("turns a 401 into the wrong-token message", async () => {
    vi.stubGlobal("fetch", async () => ({ ok: false, status: 401, json: async () => ({ error: "unauthorized" }) }));
    await expect(createHttpApi(() => "b", () => "bad").getRadar("A#1")).rejects.toThrow("access token");
  });
  it("does not tell a hosted-backend user to run pnpm api", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
    await expect(createHttpApi(() => "https://apex.example.com").getRadar("A#1")).rejects.toThrow(/^(?!.*pnpm api)/);
  });
});
