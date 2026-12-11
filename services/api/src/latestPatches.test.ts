import { describe, expect, it } from "vitest";
import { latestPatches, LATEST_MIN_GAMES } from "./latestPatches";

const games = (m: Record<string, number>) => (p: string) => m[p] ?? 0;
describe("latestPatches (O.2)", () => {
  it("keeps the newest patch alone when it has enough games", () => {
    expect(latestPatches(["26.24", "26.23", "26.22"], games({ "26.24": LATEST_MIN_GAMES }))).toEqual({ patches: ["26.24"], fallback: false });
  });
  it("falls back to the last 2 patches below the threshold", () => {
    expect(latestPatches(["26.24", "26.23", "26.22"], games({ "26.24": LATEST_MIN_GAMES - 1 }))).toEqual({ patches: ["26.24", "26.23"], fallback: true });
  });
  it("has nothing to fall back to with one patch or none", () => {
    expect(latestPatches(["26.24"], games({ "26.24": 3 }))).toEqual({ patches: ["26.24"], fallback: false });
    expect(latestPatches([], games({}))).toEqual({ patches: [], fallback: false });
  });
  it("honours a custom threshold", () => {
    expect(latestPatches(["26.24", "26.23"], games({ "26.24": 50 }), 50).fallback).toBe(false);
  });
});
