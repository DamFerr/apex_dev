import { describe, expect, it } from "vitest";
import { auc, buildStats, calibration, cleanGames, fitLogistic, formatReport, formatSweep, lossesOf, runBacktest, runPriorSweep, type GameRow, type GamePlayer } from "./backtest";

const ROLES = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];
function rng(seed: number) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const P = (team: number, champion: string, role: string, win: boolean): GamePlayer => ({ team, champion, role, win });
const team = (t: number, names: string[], win: boolean) => names.map((n, i) => P(t, n, ROLES[i], win));

/** A league where champion strength is real and lane matchups matter a little: so the backtest has something to find. */
function league(n: number, strengthScale: number, seed = 7): GameRow[] {
  const r = rng(seed), names = Array.from({ length: 24 }, (_, i) => `C${String(i).padStart(2, "0")}`);
  const s = new Map(names.map((c) => [c, (r() - 0.5) * 2 * strengthScale])), edge = (a: string, b: string) => (((a.charCodeAt(1) * 31 + a.charCodeAt(2) * 7 + b.charCodeAt(2) * 13) % 11) - 5) / 100;
  const pick = () => { const out: string[] = []; while (out.length < 5) { const c = names[Math.floor(r() * names.length)]; if (!out.includes(c)) out.push(c); } return out; };
  return Array.from({ length: n }, (_, i) => {
    const a = pick(), b = pick();
    const z = a.reduce((x, c) => x + s.get(c)!, 0) - b.reduce((x, c) => x + s.get(c)!, 0) + a.reduce((x, c, k) => x + (c < b[k] ? edge(c, b[k]) : -edge(b[k], c)), 0);
    const aWins = r() < 1 / (1 + Math.exp(-z));
    return { id: `G${i}`, endedAt: i, players: [...team(100, a, aWins), ...team(200, b, !aWins)] };
  });
}

describe("cleanGames", () => {
  const ok = (): GameRow => ({ id: "1", endedAt: 1, players: [...team(100, ["a", "b", "c", "d", "e"], true), ...team(200, ["f", "g", "h", "i", "j"], false)] });
  it("keeps a complete draft and drops broken ones", () => {
    const noRole = ok(); noRole.players[3].role = "TOP";                      // two TOPs in one team
    const twoWinners = ok(); twoWinners.players.forEach((p) => (p.win = true)); // both teams won
    const short = ok(); short.players.pop();
    expect(cleanGames([ok(), noRole, twoWinners, short]).length).toBe(1);
  });
});

describe("buildStats", () => {
  it("counts champions, lane matchups and synergies like the store (alphabetically first champion's win counts)", () => {
    const g: GameRow = { id: "1", endedAt: 1, players: [...team(100, ["a", "b", "c", "d", "e"], true), ...team(200, ["f", "g", "h", "i", "j"], false)] };
    const st = buildStats([g, g, g], 3);
    expect(st.games).toBe(3);
    expect(st.champions.find((c) => c.id === "a")).toMatchObject({ games: 3, wins: 3 });
    expect(st.matchups).toContainEqual(["a", "f", 3, 3]);          // TOP vs TOP, a won
    expect(st.matchups.find((m) => m[0] === "a" && m[1] === "g")).toBeUndefined(); // TOP vs JUNGLE is not a lane matchup
    expect(st.synergies).toContainEqual(["a", "b", 3, 3]);
    expect(st.synergies).toContainEqual(["f", "g", 3, 0]);
    expect(st.roleMatchups).toContainEqual(["a", "f", "TOP", 3, 3]);
  });
  it("leaves out pairs below the minimum", () => {
    const g: GameRow = { id: "1", endedAt: 1, players: [...team(100, ["a", "b", "c", "d", "e"], true), ...team(200, ["f", "g", "h", "i", "j"], false)] };
    expect(buildStats([g, g], 3).matchups).toEqual([]);
  });
});

describe("metrics", () => {
  it("auc: perfect = 1, reversed = 0, constant = 0.5 (ties count half)", () => {
    expect(auc([0.1, 0.2, 0.8, 0.9], [0, 0, 1, 1])).toBe(1);
    expect(auc([0.9, 0.8, 0.2, 0.1], [0, 0, 1, 1])).toBe(0);
    expect(auc([0.5, 0.5, 0.5, 0.5], [0, 1, 0, 1])).toBe(0.5);
  });
  it("log loss of a coin flip is ln 2", () => expect(lossesOf([0.5, 0.5], [0, 1]).every((l) => Math.abs(l - Math.LN2) < 1e-12)).toBe(true));
  it("calibration bins hold equal counts and ascending predictions", () => {
    const p = Array.from({ length: 100 }, (_, i) => i / 100), y = p.map((v) => (v > 0.5 ? 1 : 0)), c = calibration(p, y, 5);
    expect(c.map((b) => b.n)).toEqual([20, 20, 20, 20, 20]);
    expect(c[0].observed).toBe(0); expect(c[4].observed).toBe(1);
  });
});

describe("fitLogistic", () => {
  it("recovers known weights from simulated outcomes", () => {
    const r = rng(3), X = Array.from({ length: 20000 }, () => [(r() - 0.5) * 2, (r() - 0.5) * 2]), w = [1.5, -0.5];
    const y = X.map((x) => (r() < 1 / (1 + Math.exp(-(w[0] * x[0] + w[1] * x[1]))) ? 1 : 0)), fit = fitLogistic(X, y);
    expect(fit[0]).toBeGreaterThan(1.3); expect(fit[0]).toBeLessThan(1.7);
    expect(fit[1]).toBeGreaterThan(-0.7); expect(fit[1]).toBeLessThan(-0.3);
  });
  it("stays finite when a feature is all zeros", () => expect(fitLogistic([[0, 1], [0, -1], [0, 1], [0, -1]], [1, 0, 1, 0]).every(Number.isFinite)).toBe(true));
});

describe("runBacktest", () => {
  it("refuses to run on too few games", () => expect(() => runBacktest(league(50, 0.1))).toThrow(/too few/));
  it("finds real champion strength: beats a coin flip and the fit does not do worse than weight 1", () => {
    const r = runBacktest(league(9000, 0.35)), base = r.models[0], fitted = r.models[4];
    expect(r.games.train + r.games.fit + r.games.test).toBe(r.games.usable);
    expect(base.logLoss).toBeLessThan(Math.LN2);
    expect(base.auc).toBeGreaterThan(0.55);
    expect(fitted.weights.strength!).toBeGreaterThan(0.4);
    expect(fitted.logLoss).toBeLessThanOrEqual(base.logLoss + 0.002);
  });
  it("also reports the engine as shipped (the J.4 weights), last, without moving the other rows", () => {
    const r = runBacktest(league(2000, 0.3));
    expect(r.models).toHaveLength(10);
    expect(r.models[6].name).toMatch(/shipped/); expect(r.models[6].fitted).toBe(false);
    expect(r.models[7].name).toMatch(/strength only/); expect(r.models[7].fitted).toBe(true); expect(Object.keys(r.models[7].weights)).toEqual(["strength"]);
    expect(r.models[6].weights).toEqual({ strength: 0.68, matchup: 0.17, synergy: 0.04, scaling: 0 });
    expect(r.models[4].fitted).toBe(true);
  });
  it("reports what the pair terms add over a fitted strength-only model (nothing when only strength is real)", () => {
    const r = runBacktest(league(9000, 0.35));
    expect(Number.isFinite(r.pairGain.mean)).toBe(true); expect(r.pairGain.se).toBeGreaterThan(0);
    expect(r.pairGain.mean).toBeGreaterThan(-3 * r.pairGain.se - 0.001);
    expect(formatReport(r)).toMatch(/Pair terms \(matchup \+ synergy\) on top of a correctly scaled strength/);
  });
  it("is a coin flip when nothing is real (no false skill)", () => {
    const r = runBacktest(league(9000, 0)), base = r.models[0];
    expect(Math.abs(base.logLoss - Math.LN2)).toBeLessThan(0.01);
    expect(Math.abs(base.auc - 0.5)).toBeLessThan(0.04);
  });
  it("test games never feed their own statistics (train is strictly older)", () => {
    const rows = league(1000, 0.1), r = runBacktest(rows);
    expect(r.games.train).toBe(600); expect(r.games.fit).toBe(200); expect(r.games.test).toBe(200);
  });
  it("formats a readable report", () => {
    const text = formatReport(runBacktest(league(2000, 0.1)));
    expect(text).toMatch(/Log loss/); expect(text).toMatch(/Fitted: context only/); expect(text).toMatch(/Importance/);
  });
});

describe("runPriorSweep (J.5)", () => {
  const rows = league(3000, 0.3), sweep = runPriorSweep(rows, { priors: [30, 300, 3000], mins: [3, 10] });
  it("has one row per prior and minimum, with finite weights and losses", () => {
    expect(sweep.rows).toHaveLength(6);
    for (const r of sweep.rows) { expect(Object.values(r.weights).every(Number.isFinite)).toBe(true); expect(Number.isFinite(r.testLoss)).toBe(true); expect(r.vsBaseline.se).toBeGreaterThan(0); }
  });
  it("a bigger prior shrinks the pair terms (smaller spread) and never touches strength", () => {
    const at = (p: number) => sweep.rows.find((r) => r.pairPrior === p && r.min === 3)!;
    expect(at(3000).sd.matchup).toBeLessThan(at(30).sd.matchup);
    expect(at(3000).sd.synergy).toBeLessThan(at(30).sd.synergy);
  });
  it("the prior-30, min-3 row equals the main report's fitted row", () => {
    const main = runBacktest(rows), row = sweep.rows.find((r) => r.pairPrior === 30 && r.min === 3)!;
    expect(row.testLoss).toBeCloseTo(main.models[4].logLoss, 9);
    expect(row.weights.matchup).toBeCloseTo(main.models[4].weights.matchup!, 6);
  });
  it("is formatted as a table that names the best setting on the fit games", () => {
    const text = formatSweep(sweep);
    expect(text).toMatch(/prior {2}min/); expect(text).toMatch(/Best on the fit games: prior \d+, min \d+/);
  });
});

/** A league with damage profiles: champions C00..C11 deal physical damage, C12..C23 magic; a team with almost all of one type loses (a real damage-balance effect). */
function compLeague(n: number, effect: number, seed = 11): GameRow[] {
  const r = rng(seed), names = Array.from({ length: 24 }, (_, i) => `C${String(i).padStart(2, "0")}`), isAd = (c: string) => Number(c.slice(1)) < 12;
  const pick = () => { const out: string[] = []; while (out.length < 5) { const c = names[Math.floor(r() * names.length)]; if (!out.includes(c)) out.push(c); } return out; };
  const pen = (T: string[]) => { const ad = T.filter(isAd).length / 5; return Math.max(0, Math.max(ad, 1 - ad) - 0.75) / 0.25; }; // 0 up to 4 of 5, 1 at 5 of 5
  const prof = (c: string) => ({ dmgP: isAd(c) ? 20000 : 2000, dmgM: isAd(c) ? 2000 : 20000, dmgT: 500, taken: 15000, cc: 20 });
  return Array.from({ length: n }, (_, i) => {
    const a = pick(), b = pick(), aWins = r() < 1 / (1 + Math.exp(-effect * (pen(b) - pen(a))));
    const players = [...team(100, a, aWins), ...team(200, b, !aWins)].map((p) => ({ ...p, prof: prof(p.champion) }));
    return { id: `K${i}`, endedAt: i, duration: 1800, players };
  });
}

describe("composition in the backtest (J.5c)", () => {
  it("buildStats makes profiles and length buckets only from games with a duration (and profiles only from players that carry them)", () => {
    const plain = buildStats(league(50, 0.1)), rich = buildStats(compLeague(50, 0));
    expect(plain.profiles).toBeUndefined(); expect(plain.lengthBuckets).toBeUndefined();
    expect(rich.profiles!.reduce((s, p) => s + p.games, 0)).toBe(500);
    expect(rich.profiles![0].seconds).toBe(rich.profiles![0].games * 1800);
    expect(rich.lengthBuckets!.every((l) => l[2] === 1)).toBe(true); // 30 minutes = mid
  });
  it("finds a real damage-balance effect: positive fitted weight, a real gain over strength alone", () => {
    const r = runBacktest(compLeague(8000, 3)), c = r.composition, fitted = r.models[9];
    expect(c.coverage).toBeGreaterThan(0.9);
    expect(fitted.weights.damage!).toBeGreaterThan(0.5);
    expect(c.gain.mean).toBeLessThan(-2 * c.gain.se);
    expect(formatReport(r)).toMatch(/Composition and scaling/);
  });
  it("sees nothing when composition is not real (no false skill), and reports zero coverage without profiles", () => {
    const flat = runBacktest(compLeague(8000, 0)).composition;
    expect(Math.abs(flat.gain.mean)).toBeLessThan(2 * flat.gain.se + 0.001);
    const none = runBacktest(league(1000, 0.2)).composition;
    expect(none.coverage).toBe(0); expect(none.importance.every((i) => i.feature === "strength" || i.sd === 0)).toBe(true);
  });
  it("the engine's own hand-set penalties hurt when composition does not matter and help when it does", () => {
    const wrong = runBacktest(compLeague(8000, 0)).composition.asNow, right = runBacktest(compLeague(8000, 3)).composition.asNow;
    expect(right.mean).toBeLessThan(wrong.mean);
  });
});
