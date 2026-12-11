import { logit, shrunkEdge } from "./model";

/**
 * O.4, the bot-lane 2v2 term. A whole 2v2 (one exact duo against another) has hundreds of thousands of combinations, far too many to measure
 * from collected games, so it is taken apart into pairs. The same-role pairs (ADC v ADC, support v support) are already the matchup term and
 * the duo partners are the synergy term; what is missing are the two CROSS matchups: each ADC against the ENEMY support.
 *
 * Only the backtest uses this so far: it goes into the engine only if the backtest says it helps.
 */

/** [adc, enemy support, games, games the ADC's team won] */
export type CrossRow = [string, string, number, number];
export interface BotPick<T> { champion: T; role: string | null }

export function buildCross(games: { players: { team: number; champion: string; role: string; win: boolean }[] }[], min = 3): CrossRow[] {
  const m = new Map<string, CrossRow>();
  for (const g of games) {
    for (const a of g.players) {
      if (a.role !== "ADC") continue;
      for (const s of g.players) {
        if (s.role !== "SUPPORT" || s.team === a.team) continue;
        const k = `${a.champion}|${s.champion}`, e = m.get(k) ?? [a.champion, s.champion, 0, 0];
        e[2]++; if (a.win) e[3]++; m.set(k, e);
      }
    }
  }
  return [...m.values()].filter((r) => r[2] >= min);
}

/**
 * Log-odds edge of an ADC over an enemy support, net of what their two strengths (in those roles) already predict, so the strength term is
 * not counted twice. Shrunk toward that expectation; a pair below the minimum or never seen is 0.
 */
export function crossEdges(rows: CrossRow[], strength: (champion: string, role: "ADC" | "SUPPORT") => number, prior: number) {
  const m = new Map(rows.map(([a, s, games, wins]) => [`${a}|${s}`, shrunkEdge(wins, games, logit(strength(a, "ADC")) - logit(strength(s, "SUPPORT")), prior)] as const));
  return (adc: string, support: string) => m.get(`${adc}|${support}`) ?? 0;
}

/** Your ADC against their support, minus their ADC against your support (antisymmetric). A side whose pick is missing adds 0. */
export function botLaneTerm<T>(A: BotPick<T>[], E: BotPick<T>[], edge: (adc: T, support: T) => number): number {
  const side = (mine: BotPick<T>[], theirs: BotPick<T>[]) => {
    const a = mine.find((p) => p.role === "ADC"), s = theirs.find((p) => p.role === "SUPPORT");
    return a && s ? edge(a.champion, s.champion) : 0;
  };
  return side(A, E) - side(E, A);
}
