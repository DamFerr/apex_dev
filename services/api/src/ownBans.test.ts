import { describe, expect, it } from "vitest";
import { ownBanIn, poolGames, summariseOwnBans } from "./ownBans";
import type { RiotMatch } from "./riot";

const match = (me: { id: number; pos: string }, bans: { championId: number; pickTurn?: number }[]): RiotMatch => ({
  metadata: { matchId: "EUW1_1" },
  info: { gameDuration: 1800, gameCreation: 0, queueId: 420,
    participants: [{ puuid: "me", participantId: me.id, teamPosition: me.pos, teamId: me.id <= 5 ? 100 : 200 } as never, { puuid: "other", participantId: 9, teamPosition: "TOP", teamId: 200 } as never],
    teams: [{ teamId: 100, bans: bans.filter((b) => (b.pickTurn ?? 0) <= 5) }, { teamId: 200, bans: bans.filter((b) => (b.pickTurn ?? 0) > 5) }] } });
const ids: Record<number, string> = { 1: "Annie", 2: "Zed", 3: "Yone" };
const idOf = (k: number) => ids[k];

describe("ownBanIn", () => {
  it("takes the ban whose pick turn is my participant id", () => {
    expect(ownBanIn(match({ id: 3, pos: "MIDDLE" }, [{ championId: 1, pickTurn: 2 }, { championId: 2, pickTurn: 3 }]), "me")).toEqual({ champion: 2, role: "MID" });
  });
  it("works for the red side too", () => {
    expect(ownBanIn(match({ id: 7, pos: "UTILITY" }, [{ championId: 3, pickTurn: 7 }]), "me")).toEqual({ champion: 3, role: "SUPPORT" });
  });
  it("is null when I banned nothing (-1) or the player is missing", () => {
    expect(ownBanIn(match({ id: 3, pos: "TOP" }, [{ championId: -1, pickTurn: 3 }]), "me")).toBeNull();
    expect(ownBanIn(match({ id: 3, pos: "TOP" }, []), "nobody")).toBeNull();
  });
});

describe("summariseOwnBans", () => {
  it("counts bans overall and per role, most banned first", () => {
    const g = [match({ id: 3, pos: "MIDDLE" }, [{ championId: 2, pickTurn: 3 }]), match({ id: 3, pos: "MIDDLE" }, [{ championId: 2, pickTurn: 3 }]),
      match({ id: 3, pos: "MIDDLE" }, [{ championId: 1, pickTurn: 3 }]), match({ id: 1, pos: "TOP" }, [{ championId: 1, pickTurn: 1 }])];
    const s = summariseOwnBans(g, "me", idOf);
    expect(s.games).toBe(4);
    expect(s.all).toEqual([{ champion: "Annie", count: 2 }, { champion: "Zed", count: 2 }]);
    expect(s.byRole.find((r) => r.role === "MID")).toEqual({ role: "MID", games: 3, bans: [{ champion: "Zed", count: 2 }, { champion: "Annie", count: 1 }] });
  });
  it("skips games without a known ban or champion", () => {
    expect(summariseOwnBans([match({ id: 3, pos: "TOP" }, [{ championId: 99, pickTurn: 3 }])], "me", idOf).games).toBe(0);
  });
});

describe("poolGames", () => {
  it("defaults to 20 and keeps the value between 20 and 50", () => {
    expect([undefined, "", "abc", "5", "30", "50", "500"].map(poolGames)).toEqual([20, 20, 20, 20, 30, 50, 50]);
  });
});
