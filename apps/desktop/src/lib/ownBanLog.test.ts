import { beforeEach, describe, expect, it } from "vitest";
import { useUi } from "./store";

const e = (champion: number, at: number, riotId = "A#1") => ({ riotId, champion, role: "MID", at });
beforeEach(() => useUi.setState({ ownBanLog: [] }));

describe("logOwnBan", () => {
  it("keeps bans in order and skips the same ban repeated within minutes (client restart)", () => {
    const { logOwnBan } = useUi.getState();
    logOwnBan(e(1, 0)); logOwnBan(e(1, 60_000)); logOwnBan(e(2, 120_000)); logOwnBan(e(1, 20 * 60_000));
    expect(useUi.getState().ownBanLog.map((b) => b.champion)).toEqual([1, 2, 1]);
  });
  it("keeps only the latest 60", () => {
    for (let i = 0; i < 70; i++) useUi.getState().logOwnBan(e(i + 1, i * 3_600_000));
    expect(useUi.getState().ownBanLog).toHaveLength(60);
    expect(useUi.getState().ownBanLog[0]!.champion).toBe(11);
  });
});
