import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { api, keepSameChampion, keepSameScope, prefetchChampion } from ".";

const stub = () => ({
  champion: vi.spyOn(api, "getChampion").mockResolvedValue({ roles: ["ADC", "MID"] } as never),
  build: vi.spyOn(api, "getChampionBuild").mockResolvedValue({} as never),
  relations: vi.spyOn(api, "getChampionRelations").mockResolvedValue({} as never),
});

afterEach(() => vi.restoreAllMocks());

describe("prefetchChampion", () => {
  it("loads the summary, then the build and counters of the main role", async () => {
    const s = stub();
    await prefetchChampion(new QueryClient(), "Ezreal");
    expect(s.champion.mock.calls.map((c) => c[2])).toEqual([undefined, "ADC"]);
    expect(s.build.mock.calls[0]?.slice(0, 2)).toEqual(["Ezreal", "ADC"]);
    expect(s.relations.mock.calls[0]?.slice(0, 2)).toEqual(["Ezreal", "ADC"]);
  });

  it("does not ask again while the answers are fresh", async () => {
    const s = stub(), qc = new QueryClient();
    await prefetchChampion(qc, "Ezreal");
    await prefetchChampion(qc, "Ezreal");
    expect([s.champion.mock.calls.length, s.build.mock.calls.length, s.relations.mock.calls.length]).toEqual([2, 1, 1]);
  });

  it("stays silent and stops when the summary fails", async () => {
    const s = stub();
    s.champion.mockRejectedValue(new Error("offline"));
    await expect(prefetchChampion(new QueryClient(), "Ezreal")).resolves.toBeUndefined();
    expect(s.build).not.toHaveBeenCalled();
  });
});

describe("keepSameChampion", () => {
  const keep = keepSameChampion("http://a", "Ezreal");

  it("keeps the old numbers of the same champion", () =>
    expect(keep("old", { queryKey: ["http://a", "build", "Ezreal", "MID"] })).toBe("old"));
  it("drops another champion's or another backend's numbers", () => {
    expect(keep("old", { queryKey: ["http://a", "build", "Jinx", "ADC"] })).toBeUndefined();
    expect(keep("old", { queryKey: ["http://b", "build", "Ezreal", "ADC"] })).toBeUndefined();
    expect(keep("old", undefined)).toBeUndefined();
  });
});

describe("keepSameScope", () => {
  const keep = keepSameScope("http://a");

  it("keeps the list while the role changes", () => expect(keep("old", { queryKey: ["http://a", "champions", "MID"] })).toBe("old"));
  it("drops another backend's list", () => {
    expect(keep("old", { queryKey: ["http://b", "champions", "MID"] })).toBeUndefined();
    expect(keep("old", undefined)).toBeUndefined();
  });
});
