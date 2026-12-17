import { describe, expect, it } from "vitest";
import { syncLine } from "./championTable";

describe("syncLine", () => {
  it("says nothing without a sync or when it is done", () => {
    expect(syncLine(undefined)).toBeNull();
    expect(syncLine({ running: false, done: 10, total: 10 })).toBeNull();
  });
  it("shows progress while running", () => {
    expect(syncLine({ running: true, done: 30, total: 120 })).toBe("Loading season games: 30 of 120");
    expect(syncLine({ running: true, done: 0, total: 0 })).toBe("Looking for new games…");
  });
  it("mentions an error", () => { expect(syncLine({ running: false, done: 3, total: 9, error: "x" })).toMatch(/trying again/); });
});
