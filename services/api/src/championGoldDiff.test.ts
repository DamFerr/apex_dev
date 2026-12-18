import { describe, expect, it } from "vitest";
import { gamesToChampionStats } from "./championStats";
import { DatabaseSync } from "./sqlite";
import { makeStore } from "./store";
import { extractTimeline } from "./timeline";
import type { PlayerGame } from "./playerHistory";
import type { RiotTimeline } from "./riot";
import { matchFixture } from "./testkit";

type Shot = [number, number, number]; // gold, cs, xp
/** A timeline with a frame at each given minute; `shots[minute][playerIndex]` (index 0 = participant 1 = puuid p0). */
const tl = (shots: Record<number, Shot[]>): RiotTimeline => ({
  metadata: { participants: Array.from({ length: 10 }, (_, i) => `p${i}`) },
  info: { frames: Object.entries(shots).map(([min, rows]) => ({ timestamp: Number(min) * 60_000, events: [],
    participantFrames: Object.fromEntries(rows.map((r, i) => [String(i + 1), { totalGold: r[0], minionsKilled: r[1] - 5, jungleMinionsKilled: 5, xp: r[2] }])) })) },
});
const ten = (top: Shot, opp: Shot): Shot[] => Array.from({ length: 10 }, (_, i) => (i === 0 ? top : i === 5 ? opp : [3000, 70, 4000]));
const game = (matchId: string, champion = "Ahri", o: Partial<PlayerGame> = {}): PlayerGame => ({ puuid: "p0", matchId, startedAt: 5_000, queue: 420, champion, role: "TOP", win: true,
  kills: 4, deaths: 2, assists: 6, cs: 160, damage: 20000, seconds: 1200, kpOwn: 10, kpTeam: 20, ...o });

describe("store.playerGoldDiffs", () => {
  function setup() {
    const store = makeStore(new DatabaseSync(":memory:"));
    // p0 (Ahri, TOP, blue) against p5 (Lux, TOP, red): +600 at 15 min, +100 in the second game, no timeline in the third, a game that ended before 15 min in the fourth.
    for (const [id, t] of [["EUW1_1", tl({ 15: ten([5600, 120, 6500], [5000, 115, 6400]) })], ["EUW1_2", tl({ 15: ten([5100, 120, 6500], [5000, 115, 6400]) })], ["EUW1_3", undefined], ["EUW1_4", tl({ 10: ten([3500, 80, 4100], [3000, 70, 3900]) })]] as const) {
      store.saveMatch(matchFixture(id), "EMERALD", "euw1"); if (t) store.saveTimeline(id, extractTimeline(t));
    }
    store.savePlayerGames(["EUW1_1", "EUW1_2", "EUW1_3", "EUW1_4"].map((id) => game(id)));
    return store;
  }
  it("gives the gold lead at 15 for games where both players have the frame, and leaves the others out (never 0)", () => {
    const d = setup().playerGoldDiffs("p0");
    expect([...d]).toEqual(expect.arrayContaining([["EUW1_1", 600], ["EUW1_2", 100]]));
    expect(d.size).toBe(2);
  });
  it("respects `since` and other players", () => {
    const store = setup();
    expect(store.playerGoldDiffs("p0", 10_000).size).toBe(0);   // all games started at 5,000 ms
    expect(store.playerGoldDiffs("nobody").size).toBe(0);
  });
});

describe("gamesToChampionStats with gold diffs", () => {
  const rows = [game("A", "Ahri"), game("B", "Ahri"), game("C", "Ahri"), game("D", "Lux")];
  it("averages per champion over the games that have a diff and reports that sample size", () => {
    const s = gamesToChampionStats(rows, new Map([["A", 600], ["B", -250]]));
    expect(s.champions.find((c) => c.champion === "Ahri")).toMatchObject({ games: 3, goldDiff15: 175, timelineGames: 2 });
    expect(s.champions.find((c) => c.champion === "Lux")).toMatchObject({ games: 1, goldDiff15: null, timelineGames: 0 });
  });
  it("ignores diffs of remakes and of games that are not in the list", () => {
    const s = gamesToChampionStats([game("A", "Ahri", { seconds: 200 }), game("B", "Ahri")], new Map([["A", 9999], ["B", 50], ["ZZZ", 1]]));
    expect(s.champions[0]).toMatchObject({ games: 1, goldDiff15: 50, timelineGames: 1 });
  });
  it("without a diff map the old shape stays (no new keys)", () => {
    expect(gamesToChampionStats(rows).champions[0]).not.toHaveProperty("goldDiff15");
  });
});
