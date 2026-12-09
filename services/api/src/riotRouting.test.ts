import { describe, expect, it } from "vitest";
import { RateLimiter } from "./rateLimiter";
import { HttpRiot, PLATFORM_IDS, livePlatform, regionOf } from "./riot";

const limiter = () => { const l = new RateLimiter([{ limit: 1000, ms: 1000 }]); return { for: () => l }; };
const urls = () => { const seen: string[] = []; const r = new HttpRiot("k", limiter(), (async (u: string) => { seen.push(u); return new Response(JSON.stringify({ puuid: "p", gameName: "A", tagLine: "B" })); }) as never); return { r, seen }; };

describe("routing of the SEA platforms", () => {
  it("asks account-v1 on asia when the platform's region is sea (account-v1 has no sea host)", async () => {
    const { r, seen } = urls();
    await r.accountByPuuid("p1", regionOf("vn2")); await r.account("A", "B", regionOf("oc1"));
    expect(seen[0]).toBe("https://asia.api.riotgames.com/riot/account/v1/accounts/by-puuid/p1");
    expect(seen[1]).toBe("https://asia.api.riotgames.com/riot/account/v1/accounts/by-riot-id/A/B");
  });
  it("keeps match-v5 on sea", async () => {
    const { r, seen } = urls(); await r.matchIds("p", regionOf("sg2"), 0, 1);
    expect(seen[0]).toContain("https://sea.api.riotgames.com/lol/match/v5/");
  });
  it("th2 and ph2 are not platforms any more (their hosts are gone), they map to sg2; old match ids still read on sea", () => {
    expect(PLATFORM_IDS).not.toContain("th2"); expect(PLATFORM_IDS).not.toContain("ph2");
    expect(livePlatform("th2")).toBe("sg2"); expect(livePlatform("ph2")).toBe("sg2"); expect(livePlatform("euw1")).toBe("euw1");
    expect(regionOf("th2")).toBe("sea");
  });
});
