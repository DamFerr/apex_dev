import { describe, expect, it } from "vitest";
import { formatReport, runBacktest, type GameRow } from "./backtest";
import { botLaneTerm, buildCross, crossEdges, type CrossRow } from "./botlane";

const ROLES = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];
function rng(seed: number) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const team = (t: number, names: string[], win: boolean) => names.map((champion, i) => ({ team: t, champion, role: ROLES[i], win }));
const game = (a: string[], b: string[], aWins: boolean, i = 0): GameRow => ({ id: `G${i}`, endedAt: i, players: [...team(100, a, aWins), ...team(200, b, !aWins)] });

/** Small champion pool per role; the ONLY real effect (if `effect` > 0) is ADC against enemy support. */
function league(n: number, effect: number, seed = 5): GameRow[] {
  const r = rng(seed), one = (role: number) => `R${role}-${Math.floor(r() * 5)}`;
  const edge = (adc: string, sup: string) => (((Number(adc.slice(3)) - Number(sup.slice(3)) + 5) % 5) - 2) * effect;
  return Array.from({ length: n }, (_, i) => {
    const a = ROLES.map((_, k) => one(k)), b = ROLES.map((_, k) => one(k));
    return game(a, b, r() < 1 / (1 + Math.exp(-(edge(a[3], b[4]) - edge(b[3], a[4])))), i);
  });
}

describe("bot-lane cross matchups (O.4)", () => {
  it("counts each ADC against the enemy support only, from the ADC's side", () => {
    const g = game(["a", "b", "c", "d", "e"], ["f", "g", "h", "i", "j"], true);
    expect(buildCross([g, g, g], 3)).toEqual([["d", "j", 3, 3], ["i", "e", 3, 0]]);
    expect(buildCross([g, g], 3)).toEqual([]);
  });
  it("shrinks toward what the strengths predict; an unseen pair is 0", () => {
    const rows: CrossRow[] = [["adc", "sup", 100, 70], ["even", "sup", 100, 50]], edge = crossEdges(rows, () => 0.5, 30);
    expect(edge("adc", "sup")).toBeGreaterThan(0);
    expect(edge("adc", "sup")).toBeLessThan(Math.log(0.7 / 0.3));
    expect(edge("even", "sup")).toBeCloseTo(0, 9);
    expect(edge("adc", "other")).toBe(0);
  });
  it("is antisymmetric and 0 for a side with a missing pick", () => {
    const edge = (a: string, s: string) => (a === "d" && s === "j" ? 0.2 : a === "i" && s === "e" ? 0.05 : 0);
    const A = [{ champion: "d", role: "ADC" }, { champion: "e", role: "SUPPORT" }], E = [{ champion: "i", role: "ADC" }, { champion: "j", role: "SUPPORT" }];
    expect(botLaneTerm(A, E, edge)).toBeCloseTo(0.15, 9);
    expect(botLaneTerm(E, A, edge)).toBeCloseTo(-0.15, 9);
    expect(botLaneTerm(A.slice(0, 1), E, edge)).toBeCloseTo(0.2, 9);
    expect(botLaneTerm([], E, edge)).toBe(0);
  });
});

describe("backtest verdict for the bot-lane term", () => {
  it("keeps it when the cross matchups are real", () => {
    const r = runBacktest(league(8000, 0.3)), b = r.botLane;
    expect(b.weights.botlane).toBeGreaterThan(0.3);
    expect(b.gain.mean).toBeLessThan(-2 * b.gain.se);
    expect(b.keep).toBe(true);
    expect(formatReport(r)).toMatch(/VERDICT: KEEP the bot-lane term/);
  });
  it("drops it when there is nothing to find", () => {
    const r = runBacktest(league(8000, 0));
    expect(r.botLane.keep).toBe(false);
    expect(formatReport(r)).toMatch(/VERDICT: DROP the bot-lane term/);
  });
});
