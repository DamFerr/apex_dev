import { describe, expect, it } from "vitest";
import { poolGames } from "./poolWindow";

describe("poolGames", () => {
  it("defaults to 20 and keeps the value between 20 and 50", () => {
    expect([undefined, "", "abc", "5", "30", "50", "500"].map(poolGames)).toEqual([20, 20, 20, 20, 30, 50, 50]);
  });
});
