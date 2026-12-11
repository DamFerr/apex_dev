import type { DraftStats, Role } from "@apex/schema";
import { botLaneTerm, buildCross, crossEdges } from "./botlane";
import { teamComp } from "./comp";
import { compTerms, matchupTerms, scalingTerms, strengthTerm, synergyTerms, type Pick } from "./engine";
import { PAIR_PRIOR, PP, TERM_WEIGHTS, sigmoid } from "./model";
import { createRealData } from "./real";

/**
 * Backtest of the draft model (J.3) and the weight fit (the data-driven part of J.4). Pure functions, no database here:
 * `scripts/backtest-draft.mjs` reads the games and calls `runBacktest`. Not part of the app bundle (not exported from index.ts).
 *
 * Method: games are sorted by time and cut into TRAIN (oldest, builds the statistics exactly like `store.draftStats`), FIT (finds term weights)
 * and TEST (reports). Every game's terms come from the engine's own `strengthTerm`, `matchupTerms` and `synergyTerms` using ONLY the TRAIN
 * statistics, so no game ever predicts itself. Composition and scaling are tested from profiles and length buckets rebuilt from TRAIN (J.5c),
 * the bot-lane cross matchups (O.4) in `botLaneReport`. Mastery is not tested: there is no pool data.
 */

/** Damage to champions by type, damage taken and CC time of one player in one game (the `dmg_p`, `dmg_m`, `dmg_t`, `taken`, `cc` columns); absent on older stored games. */
export interface PlayerProf { dmgP: number; dmgM: number; dmgT: number; taken: number; cc: number }
export interface GamePlayer { team: number; champion: string; role: string; win: boolean; prof?: PlayerProf }
/** `duration` in seconds: needed for the composition profiles (per minute) and the length buckets (scaling); games without it add nothing to those. */
export interface GameRow { id: string; endedAt: number; players: GamePlayer[]; duration?: number }

/** Only complete drafts are usable: two teams of five, five different roles per team, and a consistent result (one team won, the other lost). */
export function cleanGames(rows: GameRow[]): GameRow[] {
  return rows.filter((g) => {
    if (g.players.length !== 10) return false;
    const teams = [...new Set(g.players.map((p) => p.team))];
    if (teams.length !== 2) return false;
    const wins: boolean[] = [];
    for (const t of teams) {
      const ps = g.players.filter((p) => p.team === t);
      if (ps.length !== 5 || new Set(ps.map((p) => p.role)).size !== 5) return false;
      if (new Set(ps.map((p) => p.win)).size !== 1) return false;
      wins.push(ps[0].win);
    }
    return wins[0] !== wins[1];
  });
}

/** The same statistics `store.draftStats` returns (champions, role champions, lane matchups, synergies), from the given games only. */
export function buildStats(games: GameRow[], min = 3): DraftStats {
  const champ = new Map<string, { games: number; wins: number; roles: Map<string, number> }>(), roleChamp = new Map<string, { id: string; role: string; games: number; wins: number }>();
  const lane = new Map<string, [number, number]>(), laneRole = new Map<string, [string, string, string, number, number]>(), syn = new Map<string, [number, number]>();
  const prof = new Map<string, { id: string; role: string; games: number; phys: number; magic: number; trueDmg: number; taken: number; cc: number; seconds: number }>(), len = new Map<string, [string, string, number, number, number]>();
  const bump = (m: Map<string, [number, number]>, k: string, w: boolean) => { const e = m.get(k) ?? [0, 0]; e[0]++; if (w) e[1]++; m.set(k, e); };
  for (const g of games) {
    for (const p of g.players) {
      const c = champ.get(p.champion) ?? { games: 0, wins: 0, roles: new Map() };
      c.games++; if (p.win) c.wins++; c.roles.set(p.role, (c.roles.get(p.role) ?? 0) + 1); champ.set(p.champion, c);
      const rk = `${p.champion}|${p.role}`, r = roleChamp.get(rk) ?? { id: p.champion, role: p.role, games: 0, wins: 0 };
      r.games++; if (p.win) r.wins++; roleChamp.set(rk, r);
      if (g.duration && g.duration > 0) {
        if (p.prof) { // like `store.compProfiles`: per champion AND role, only games that carry the columns
          const e = prof.get(rk) ?? { id: p.champion, role: p.role, games: 0, phys: 0, magic: 0, trueDmg: 0, taken: 0, cc: 0, seconds: 0 };
          e.games++; e.phys += p.prof.dmgP; e.magic += p.prof.dmgM; e.trueDmg += p.prof.dmgT; e.taken += p.prof.taken; e.cc += p.prof.cc; e.seconds += g.duration; prof.set(rk, e);
        }
        const bucket = g.duration < 1500 ? 0 : g.duration > 1980 ? 2 : 1, lk = `${rk}|${bucket}`, l = len.get(lk) ?? [p.champion, p.role, bucket, 0, 0]; // under 25 min, over 33 min, as `store.lengthBuckets`
        l[3]++; if (p.win) l[4]++; len.set(lk, l);
      }
    }
    for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) {
      const a = g.players[i], b = g.players[j], [x, y] = a.champion < b.champion ? [a, b] : [b, a]; // alphabetically first = x, its win counts
      if (a.team === b.team) bump(syn, `${x.champion}|${y.champion}`, x.win);
      else if (a.role === b.role) {
        bump(lane, `${x.champion}|${y.champion}`, x.win);
        const k = `${x.champion}|${y.champion}|${x.role}`, e = laneRole.get(k) ?? [x.champion, y.champion, x.role, 0, 0];
        e[3]++; if (x.win) e[4]++; laneRole.set(k, e);
      }
    }
  }
  const pairs = (m: Map<string, [number, number]>) => [...m].filter(([, v]) => v[0] >= min).map(([k, v]) => { const [x, y] = k.split("|"); return [x, y, v[0], v[1]] as [string, string, number, number]; });
  return {
    games: games.length,
    champions: [...champ].map(([id, e]) => ({ id, games: e.games, wins: e.wins, roles: [...e.roles].filter(([, n]) => n >= Math.max(2, e.games * 0.1)).map(([r]) => r) })),
    matchups: pairs(lane), synergies: pairs(syn), roleChampions: [...roleChamp.values()],
    roleMatchups: [...laneRole.values()].filter((v) => v[3] >= min),
    ...(prof.size ? { profiles: [...prof.values()] } : {}), ...(len.size ? { lengthBuckets: [...len.values()] } : {}),
  };
}

/**
 * The terms of one game in log-odds, from the point of view of the team with the lower team number; `y` = 1 when that team won.
 * damage, frontline, cc: the engine's composition terms (0 unless BOTH teams are fully measured from the TRAIN profiles, `compOk`); scaling: the engine's scaling term (0 without measured picks).
 */
export interface Sample { strength: number; matchup: number; synergy: number; damage: number; frontline: number; cc: number; scaling: number; compOk: boolean; y: 0 | 1 }
export type FeatureName = "strength" | "matchup" | "synergy" | "damage" | "frontline" | "cc" | "scaling";
/** Layer A: the terms of J.3 to J.5. */
const FEATURES: FeatureName[] = ["strength", "matchup", "synergy"];
const COMP_FEATURES: FeatureName[] = ["damage", "frontline", "cc", "scaling"];
const ALL_FEATURES: FeatureName[] = [...FEATURES, ...COMP_FEATURES];
const COMP_LABEL: Record<string, FeatureName> = { "Damage balance": "damage", "Frontline": "frontline", "Crowd control": "cc" };

export function samplesOf(games: GameRow[], stats: DraftStats, pairPrior?: number): Sample[] {
  const keyOf = new Map(stats.champions.map((c, i) => [c.id, i + 1] as const)); // numeric keys for the engine; unseen champions get fresh keys below
  const data = createRealData(stats, keyOf, () => [], { pairPrior }), base = data.baseline?.() ?? null;
  const out: Sample[] = [];
  for (const g of games) {
    const first = Math.min(...g.players.map((p) => p.team)), picks = (mine: boolean): Pick[] => g.players.filter((p) => (p.team === first) === mine)
      .map((p) => ({ champion: keyOf.get(p.champion) ?? -1, role: p.role as Role }));  // -1 = never seen in TRAIN: every number is neutral (0.5 / 0)
    const A = picks(true), E = picks(false), sum = (terms: { z: number }[]) => terms.reduce((s, t) => s + t.z, 0);
    // Composition only where the engine would MEASURE it (every pick of both teams has a train profile and there is a baseline); the class-tag fallback needs tags this backtest does not have.
    const measured = (T: Pick[]) => teamComp(T, (c, r) => data.profile?.(c, r), data.tags).measured, compOk = base !== null && measured(A) && measured(E);
    const comp: Record<string, number> = { damage: 0, frontline: 0, cc: 0 };
    if (compOk) for (const t of compTerms(A, E, data)) { const f = COMP_LABEL[t.label]; if (f) comp[f] += t.z; }
    out.push({ strength: sum(strengthTerm(A, E, data)), matchup: sum(matchupTerms(A, E, data)), synergy: sum(synergyTerms(A, E, data)), damage: comp.damage, frontline: comp.frontline, cc: comp.cc, scaling: sum(scalingTerms(A, E, data)), compOk,
      y: g.players.find((p) => p.team === first)!.win ? 1 : 0 });
  }
  return out;
}

// ---- Logistic regression (no intercept: every term is antisymmetric, a draft has no "home side") ----------------------------------------
function solve(a: number[][], b: number[]): number[] { // Gaussian elimination with partial pivoting, small systems only
  const n = b.length, m = a.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    const d = m[c][c] || 1e-12;
    for (let r = c + 1; r < n; r++) { const f = m[r][c] / d; for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k]; }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = m[r][n]; for (let k = r + 1; k < n; k++) s -= m[r][k] * x[k]; x[r] = s / (m[r][r] || 1e-12); }
  return x;
}

/** Ridge logistic regression by Newton steps. `l2` pulls every weight toward 0 a little (1 = about one game's worth), enough to keep a collinear fit finite. */
export function fitLogistic(X: number[][], y: number[], l2 = 1, iterations = 30): number[] {
  const k = X[0]?.length ?? 0, w = new Array<number>(k).fill(0);
  for (let it = 0; it < iterations; it++) {
    const g = w.map((wj) => -l2 * wj), H = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => (i === j ? l2 : 0)));
    for (let i = 0; i < X.length; i++) {
      const p = sigmoid(X[i].reduce((s, xv, j) => s + xv * w[j], 0)), v = p * (1 - p);
      for (let a = 0; a < k; a++) { g[a] += (y[i] - p) * X[i][a]; for (let b = 0; b < k; b++) H[a][b] += v * X[i][a] * X[i][b]; }
    }
    const d = solve(H, g); let step = 0;
    for (let j = 0; j < k; j++) { w[j] += d[j]; step = Math.max(step, Math.abs(d[j])); }
    if (step < 1e-9) break;
  }
  return w;
}

// ---- Metrics -----------------------------------------------------------------------------------------------------------------------
const clip = (p: number) => Math.min(1 - 1e-9, Math.max(1e-9, p));
/** Per-game log loss (lower is better; a coin flip is ln 2 = 0.6931). */
export const lossesOf = (p: number[], y: number[]) => p.map((pi, i) => -(y[i] ? Math.log(clip(pi)) : Math.log(1 - clip(pi))));
const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const sd = (a: number[]) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); };

/** Probability that a won game gets a higher prediction than a lost one (0.5 = no skill, ties count half). Rank based, so O(n log n). */
export function auc(p: number[], y: number[]): number {
  const idx = p.map((_, i) => i).sort((a, b) => p[a] - p[b]), rank = new Array<number>(p.length);
  for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && p[idx[j + 1]] === p[idx[i]]) j++; const r = (i + j) / 2 + 1; for (let k = i; k <= j; k++) rank[idx[k]] = r; i = j + 1; }
  const pos = y.filter((v) => v === 1).length, neg = y.length - pos;
  if (!pos || !neg) return 0.5;
  return (y.reduce((s, v, i) => s + (v === 1 ? rank[i] : 0), 0) - (pos * (pos + 1)) / 2) / (pos * neg);
}

/** Equal-count bins over the sorted predictions: mean predicted vs observed win rate. A calibrated model has both columns equal. */
export function calibration(p: number[], y: number[], bins = 5): { n: number; predicted: number; observed: number }[] {
  const idx = p.map((_, i) => i).sort((a, b) => p[a] - p[b]), out: { n: number; predicted: number; observed: number }[] = [];
  for (let b = 0; b < bins; b++) {
    const part = idx.slice(Math.floor((b * idx.length) / bins), Math.floor(((b + 1) * idx.length) / bins));
    if (part.length) out.push({ n: part.length, predicted: mean(part.map((i) => p[i])), observed: mean(part.map((i) => y[i])) });
  }
  return out;
}

// ---- The report --------------------------------------------------------------------------------------------------------------------
export interface ModelReport { name: string; weights: Partial<Record<FeatureName, number>>; fitted: boolean; logLoss: number; auc: number; accuracy: number;
  /** Log loss minus the strength-only baseline's, with its standard error: negative = better; |mean| under 2 x se = no real difference. */
  vsBaseline: { mean: number; se: number }; calibration: { n: number; predicted: number; observed: number }[] }
export interface BacktestReport { games: { usable: number; train: number; fit: number; test: number }; models: ModelReport[];
  /** Effect of one standard deviation of each term on the test games, with the FITTED weights (all three terms): log-odds and percentage points near an even game. */
  importance: { feature: FeatureName; weight: number; sd: number; logOdds: number; pp: number }[];
  /** Fitted strength + matchup + synergy minus fitted strength only, per test game (J.5): what the pair terms add once strength is scaled correctly. Negative = they help; under 2 x se = no real gain. */
  pairGain: { mean: number; se: number };
  /**
   * J.5c, composition (damage balance, frontline, crowd control) and scaling, as the engine computes them from profiles built on the TRAIN games only.
   * `coverage`: share of test games where both teams are fully measured (composition terms are 0 elsewhere). `gain`: fitted strength + composition minus fitted
   * strength only (what composition adds, paired, negative = helps); `asNow`: the shipped engine plus composition at the engine's own weight 1, minus the shipped engine
   * (negative = the hand-set penalties help, positive = they hurt). `importance`: effect of one sd of each term with the fitted strength + composition weights.
   */
  composition: { coverage: number; gain: { mean: number; se: number }; asNow: { mean: number; se: number }; importance: { feature: FeatureName; weight: number; sd: number; logOdds: number; pp: number }[] };
  botLane: BotLaneReport }

/**
 * O.4: fitted strength + matchup + synergy + bot lane against the fitted model without it, on the test games.
 * `prior` is the one of `BOT_PRIORS` with the lowest FIT loss; `coverage` = share of test games where the term is not 0;
 * `gain` = log loss with minus without (negative = helps); `keep` = positive weight AND a gain of more than 2 x se.
 */
export interface BotLaneReport { prior: number; weights: { strength: number; matchup: number; synergy: number; botlane: number }; sd: number; pp: number; coverage: number;
  gain: { mean: number; se: number }; keep: boolean }
export const BOT_PRIORS = [PAIR_PRIOR, 100, 300, 1000];

function botLaneReport(train: GameRow[], fit: GameRow[], test: GameRow[], stats: DraftStats, fitS: Sample[], testS: Sample[], without: Partial<Record<FeatureName, number>>, min: number, l2: number): BotLaneReport {
  const keyOf = new Map(stats.champions.map((c, i) => [c.id, i + 1] as const)), data = createRealData(stats, keyOf, () => []);
  const rows = buildCross(train, min), yF = fitS.map((s) => s.y), yT = testS.map((s) => s.y);
  const base = (s: Sample) => FEATURES.map((f) => s[f]);
  const tries = BOT_PRIORS.map((prior) => {
    const edge = crossEdges(rows, (c, role) => data.strength(keyOf.get(c) ?? -1, role), prior);
    const term = (games: GameRow[]) => games.map((g) => { // same point of view as `samplesOf`: the team with the lower number
      const first = Math.min(...g.players.map((p) => p.team));
      return botLaneTerm(g.players.filter((p) => p.team === first), g.players.filter((p) => p.team !== first), edge);
    });
    const X = term(fit).map((b, i) => [...base(fitS[i]), b]), w = fitLogistic(X, yF, l2);
    const fitLoss = mean(lossesOf(X.map((x) => sigmoid(x.reduce((z, v, j) => z + v * w[j], 0))), yF));
    return { prior, w, fitLoss, testTerm: term(test) };
  });
  const best = tries.reduce((a, b) => (b.fitLoss < a.fitLoss ? b : a));
  const z = (s: Sample) => FEATURES.reduce((sum, f) => sum + (without[f] ?? 0) * s[f], 0);
  const lossWithout = lossesOf(testS.map((s) => sigmoid(z(s))), yT);
  const lossWith = lossesOf(testS.map((s, i) => sigmoid([...base(s), best.testTerm[i]].reduce((sum, v, j) => sum + v * best.w[j], 0))), yT);
  const d = lossWith.map((l, i) => l - lossWithout[i]), gain = { mean: mean(d), se: sd(d) / Math.sqrt(d.length) };
  const [strength, matchup, synergy, botlane] = best.w, spread = sd(best.testTerm);
  return { prior: best.prior, weights: { strength, matchup, synergy, botlane }, sd: spread, pp: botlane * spread * PP,
    coverage: mean(best.testTerm.map((t) => (t !== 0 ? 1 : 0))), gain, keep: botlane > 0 && gain.mean < -2 * gain.se };
}

export interface BacktestOptions { trainFrac?: number; fitFrac?: number; min?: number; l2?: number; /** Pair shrinkage prior (default `PAIR_PRIOR`). */ pairPrior?: number }

/** The owner's wish of Dec 6 2026 (importance out of 10, read as weights): strength 3.5, matchup 9, synergy 8. An INPUT to compare, not a recommendation. */
export const OWNER_WISH: Record<FeatureName, number> = { strength: 0.35, matchup: 0.9, synergy: 0.8 };

/** Clean, sort oldest to newest and cut into train / fit / test (shared by `runBacktest` and `runPriorSweep`). */
function splitGames(rowsIn: GameRow[], trainFrac: number, fitFrac: number) {
  const rows = cleanGames(rowsIn).sort((a, b) => a.endedAt - b.endedAt);
  if (rows.length < 200) throw new Error(`Only ${rows.length} usable games (complete 5v5 drafts with roles): too few to backtest, collect more first.`);
  const nTrain = Math.floor(rows.length * trainFrac), nFit = Math.floor(rows.length * fitFrac);
  return { rows, train: rows.slice(0, nTrain), fit: rows.slice(nTrain, nTrain + nFit), test: rows.slice(nTrain + nFit) };
}

export function runBacktest(rowsIn: GameRow[], opts: BacktestOptions = {}): BacktestReport {
  const { trainFrac = 0.6, fitFrac = 0.2, min = 3, l2 = 1 } = opts;
  const { rows, train, fit, test } = splitGames(rowsIn, trainFrac, fitFrac);
  const stats = buildStats(train, min), fitS = samplesOf(fit, stats, opts.pairPrior), testS = samplesOf(test, stats, opts.pairPrior), yT = testS.map((s) => s.y);
  const fitWeights = (features: FeatureName[]) => { const w = fitLogistic(fitS.map((s) => features.map((f) => s[f])), fitS.map((s) => s.y), l2); return Object.fromEntries(features.map((f, i) => [f, w[i]])) as Partial<Record<FeatureName, number>>; };
  const specs: { name: string; weights: Partial<Record<FeatureName, number>>; fitted: boolean }[] = [
    { name: "Strength only (weight 1)", weights: { strength: 1 }, fitted: false },
    { name: "Engine as now: strength + matchup + synergy (all weights 1)", weights: { strength: 1, matchup: 1, synergy: 1 }, fitted: false },
    { name: "Context only as now: matchup + synergy (weights 1)", weights: { matchup: 1, synergy: 1 }, fitted: false },
    { name: "Owner's wish (strength .35, matchup .9, synergy .8)", weights: OWNER_WISH, fitted: false },
    { name: "Fitted: strength + matchup + synergy", weights: fitWeights(["strength", "matchup", "synergy"]), fitted: true },
    { name: "Fitted: context only (matchup + synergy)", weights: fitWeights(["matchup", "synergy"]), fitted: true },
    { name: "Engine as shipped (J.4 TERM_WEIGHTS)", weights: { ...TERM_WEIGHTS }, fitted: false }, // appended: specs[0], specs[4] and specs[7] are used below
    { name: "Fitted: strength only (the same scale-down, no pair terms)", weights: fitWeights(["strength"]), fitted: true },
    { name: "Shipped engine + composition and scaling as now (their weights 1)", weights: { ...TERM_WEIGHTS, damage: 1, frontline: 1, cc: 1, scaling: 1 }, fitted: false },
    { name: "Fitted: strength + composition (damage, frontline, crowd control) + scaling", weights: fitWeights(["strength", ...COMP_FEATURES]), fitted: true },
  ];
  const predict = (weights: Partial<Record<FeatureName, number>>) => testS.map((s) => sigmoid(ALL_FEATURES.reduce((z, f) => z + (weights[f] ?? 0) * s[f], 0)));
  const baseLoss = lossesOf(predict(specs[0].weights), yT);
  const models = specs.map((m): ModelReport => {
    const p = predict(m.weights), loss = lossesOf(p, yT), diff = loss.map((l, i) => l - baseLoss[i]);
    return { ...m, logLoss: mean(loss), auc: auc(p, yT), accuracy: mean(p.map((pi, i) => ((pi > 0.5) === (yT[i] === 1) ? 1 : 0))),
      vsBaseline: { mean: mean(diff), se: sd(diff) / Math.sqrt(diff.length) }, calibration: calibration(p, yT) };
  });
  const all = specs[4].weights, importance = FEATURES.map((feature) => { const s = sd(testS.map((x) => x[feature])), w = all[feature] ?? 0; return { feature, weight: w, sd: s, logOdds: w * s, pp: w * s * PP }; });
  // Do the pair terms earn their place? Paired test-game loss of the fitted full model minus the fitted strength-only model (negative = the pair terms help).
  const lossStrOnly = lossesOf(predict(specs[7].weights), yT), dPair = lossesOf(predict(specs[4].weights), yT).map((l, i) => l - lossStrOnly[i]);
  const paired = (a: number[], b: number[]) => { const d = a.map((l, i) => l - b[i]); return { mean: mean(d), se: sd(d) / Math.sqrt(d.length) }; };
  const lossOf = (i: number) => lossesOf(predict(specs[i].weights), yT), cw = specs[9].weights;
  const compImportance = ["strength" as FeatureName, ...COMP_FEATURES].map((feature) => { const s = sd(testS.map((x) => x[feature])), w = cw[feature] ?? 0; return { feature, weight: w, sd: s, logOdds: w * s, pp: w * s * PP }; });
  return { games: { usable: rows.length, train: train.length, fit: fit.length, test: test.length }, models, importance, pairGain: { mean: mean(dPair), se: sd(dPair) / Math.sqrt(dPair.length) },
    composition: { coverage: mean(testS.map((s) => (s.compOk ? 1 : 0))), gain: paired(lossOf(9), lossStrOnly), asNow: paired(lossOf(8), lossOf(6)), importance: compImportance },
    botLane: botLaneReport(train, fit, test, stats, fitS, testS, specs[4].weights, min, l2) };
}

// ---- J.5: how strongly to shrink the pair terms ------------------------------------------------------------------------------------
export interface SweepRow { pairPrior: number; min: number; weights: Record<FeatureName, number>; fitLoss: number; testLoss: number; auc: number;
  /** Test log loss minus the strength-only (weight 1) baseline's, with its standard error (negative = better). */ vsBaseline: { mean: number; se: number };
  /** Standard deviation of the matchup and synergy terms on the test games (shrinks as the prior grows). */ sd: { matchup: number; synergy: number } }

/**
 * For every (pair prior, minimum games per pair): rebuild the statistics from TRAIN, fit the three weights on FIT, report TEST. Stronger shrinkage
 * (a bigger prior) makes rare pairs count less, so a noisy term should get a weight closer to 1 and a lower test log loss; if no setting beats the
 * default by more than 2 x se, the pair terms are simply small and the prior is not the problem. Choose by the FIT loss, read the TEST column.
 */
export function runPriorSweep(rowsIn: GameRow[], opts: { priors?: number[]; mins?: number[]; trainFrac?: number; fitFrac?: number; l2?: number } = {}): { games: BacktestReport["games"]; rows: SweepRow[] } {
  const { priors = [PAIR_PRIOR, 100, 300, 1000, 3000], mins = [3, 10], trainFrac = 0.6, fitFrac = 0.2, l2 = 1 } = opts;
  const { rows, train, fit, test } = splitGames(rowsIn, trainFrac, fitFrac), out: SweepRow[] = [];
  let baseLoss: number[] | null = null;
  for (const min of mins) {
    const stats = buildStats(train, min);
    for (const pairPrior of priors) {
      const fitS = samplesOf(fit, stats, pairPrior), testS = samplesOf(test, stats, pairPrior), yF = fitS.map((s) => s.y), yT = testS.map((s) => s.y);
      const w = fitLogistic(fitS.map((s) => FEATURES.map((f) => s[f])), yF, l2), at = (S: Sample[]) => S.map((s) => sigmoid(FEATURES.reduce((z, f, i) => z + w[i] * s[f], 0)));
      const pT = at(testS), lossT = lossesOf(pT, yT);
      baseLoss ??= lossesOf(testS.map((s) => sigmoid(s.strength)), yT); // strength only, weight 1: the same baseline as the main report (strength does not depend on the pair prior)
      const diff = lossT.map((l, i) => l - baseLoss![i]);
      out.push({ pairPrior, min, weights: { strength: w[0], matchup: w[1], synergy: w[2] }, fitLoss: mean(lossesOf(at(fitS), yF)), testLoss: mean(lossT), auc: auc(pT, yT),
        vsBaseline: { mean: mean(diff), se: sd(diff) / Math.sqrt(diff.length) }, sd: { matchup: sd(testS.map((s) => s.matchup)), synergy: sd(testS.map((s) => s.synergy)) } });
    }
  }
  return { games: { usable: rows.length, train: train.length, fit: fit.length, test: test.length }, rows: out };
}

const f3 = (n: number) => n.toFixed(4), pc = (n: number) => `${(n * 100).toFixed(1)}%`;
export function formatReport(r: BacktestReport): string {
  const L: string[] = [];
  L.push(`Games: ${r.games.usable} usable (train ${r.games.train} builds the statistics, fit ${r.games.fit} finds the weights, test ${r.games.test} is reported). Oldest to newest.`);
  L.push("", "Log loss: lower is better (coin flip = 0.6931). AUC: 0.5 = no skill. 'vs baseline' = log loss minus the strength-only model's; a difference smaller than 2 x se is noise.", "");
  for (const m of r.models) {
    L.push(`${m.name}${m.fitted ? "  [fitted]" : ""}`, `  weights: ${ALL_FEATURES.filter((f) => m.weights[f] !== undefined).map((f) => `${f} ${m.weights[f]!.toFixed(3)}`).join(", ")}`,
      `  log loss ${f3(m.logLoss)}  AUC ${m.auc.toFixed(4)}  accuracy ${pc(m.accuracy)}  vs baseline ${m.vsBaseline.mean >= 0 ? "+" : ""}${f3(m.vsBaseline.mean)} (se ${f3(m.vsBaseline.se)})`,
      `  calibration (predicted -> observed, ${m.calibration.map((c) => c.n)[0] ?? 0} games per bin): ${m.calibration.map((c) => `${pc(c.predicted)}->${pc(c.observed)}`).join("  ")}`);
  }
  L.push("", "Importance with the fitted weights (effect of one standard deviation of each term on the test games):");
  for (const i of r.importance) L.push(`  ${i.feature.padEnd(9)} weight ${i.weight.toFixed(3)}  sd ${i.sd.toFixed(3)}  = ${i.logOdds.toFixed(3)} log-odds, about ${i.pp.toFixed(2)} pp`);
  L.push("", `Pair terms (matchup + synergy) on top of a correctly scaled strength: log loss ${r.pairGain.mean >= 0 ? "+" : ""}${f3(r.pairGain.mean)} (se ${f3(r.pairGain.se)}), ${Math.abs(r.pairGain.mean) < 2 * r.pairGain.se ? "NOT distinguishable from noise" : r.pairGain.mean < 0 ? "a real gain" : "WORSE"}.`);
  const c = r.composition, sg = (x: { mean: number; se: number }) => `${x.mean >= 0 ? "+" : ""}${f3(x.mean)} (se ${f3(x.se)})`, verdict = (x: { mean: number; se: number }) => (Math.abs(x.mean) < 2 * x.se ? "NOT distinguishable from noise" : x.mean < 0 ? "a real gain" : "WORSE");
  L.push("", `Composition and scaling (profiles from the train games; both teams fully measured in ${pc(c.coverage)} of the test games, the terms are 0 in the others):`,
    `  fitted strength + composition vs fitted strength only: log loss ${sg(c.gain)}, ${verdict(c.gain)}.`,
    `  the engine's hand-set penalties (weight 1) added to the shipped engine: log loss ${sg(c.asNow)}, ${verdict(c.asNow)}.`);
  for (const i of c.importance) L.push(`  ${i.feature.padEnd(9)} weight ${i.weight.toFixed(3)}  sd ${i.sd.toFixed(3)}  = ${i.logOdds.toFixed(3)} log-odds, about ${i.pp.toFixed(2)} pp`);
  const b = r.botLane;
  L.push("", `Bot-lane 2v2 (O.4: each ADC against the enemy support, on top of strength + matchup + synergy; prior ${b.prior} chosen on the fit games; the term is not 0 in ${pc(b.coverage)} of the test games):`,
    `  weights: strength ${b.weights.strength.toFixed(3)}, matchup ${b.weights.matchup.toFixed(3)}, synergy ${b.weights.synergy.toFixed(3)}, botlane ${b.weights.botlane.toFixed(3)}  (one sd ${b.sd.toFixed(3)}, about ${b.pp.toFixed(2)} pp)`,
    `  log loss with the term minus without: ${sg(b.gain)}, ${verdict(b.gain)}.`,
    `  VERDICT: ${b.keep ? "KEEP the bot-lane term" : "DROP the bot-lane term"}`);
  L.push("", "Weights near 1 mean the engine's scale is right; well under 1 means the term is noisier than it looks (damp it); over 1 means it is under-used.");
  return L.join("\n");
}

export function formatSweep(r: ReturnType<typeof runPriorSweep>): string {
  const L = [`Games: ${r.games.usable} usable (train ${r.games.train}, fit ${r.games.fit}, test ${r.games.test}). Weights are refitted for every row; 'vs baseline' is the test log loss minus strength-only (weight 1); differences under 2 x se are noise.`, "",
    "prior  min | weights (strength matchup synergy) | fit loss  test loss  vs baseline (se)  AUC    | sd matchup  sd synergy"];
  for (const s of r.rows) L.push(`${String(s.pairPrior).padStart(5)}  ${String(s.min).padStart(3)} | ${FEATURES.map((f) => s.weights[f].toFixed(3).padStart(8)).join(" ")} | ${f3(s.fitLoss)}   ${f3(s.testLoss)}    ${(s.vsBaseline.mean >= 0 ? "+" : "") + f3(s.vsBaseline.mean)} (${f3(s.vsBaseline.se)})  ${s.auc.toFixed(4)} | ${s.sd.matchup.toFixed(3)}      ${s.sd.synergy.toFixed(3)}`);
  const best = [...r.rows].sort((a, b) => a.fitLoss - b.fitLoss)[0], now = r.rows.find((s) => s.pairPrior === PAIR_PRIOR && s.min === 3);
  L.push("", `Best on the fit games: prior ${best.pairPrior}, min ${best.min} (test log loss ${f3(best.testLoss)}).${now ? ` Current setting (prior ${PAIR_PRIOR}, min 3): test log loss ${f3(now.testLoss)}.` : ""}`);
  return L.join("\n");
}
