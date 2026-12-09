/**
 * Build types of the build block. Only games WITH a timeline know the purchase order, so only they NAME the types. A game without one joins the type whose
 * players own the same items; the slot order of its inventory is never read (it split one build into "types" with no timeline game at all).
 */
import type { BuildRow, ItemMeta } from "./build";
import { ints, keptItems } from "./buildItems";
import { buildGroups, MIN_COMPLETE_GAMES } from "./buildKinds";
import type { ItemRules } from "./itemRules";

export interface BuildType { label: ReturnType<typeof buildGroups>[number]["label"]; rows: BuildRow[] }

export function buildTypes(rows: BuildRow[], items: Map<number, ItemMeta>, rules: ItemRules): BuildType[] {
  const owned = (r: BuildRow) => [...keptItems(r, rules)].filter(rules.isLegendary);
  const timed = rows.filter((r) => ints(r.buys).length), full = timed.filter((r) => owned(r).length >= 3);
  const asTypes = (list: BuildRow[]) => buildGroups(list, items).map((g): BuildType => ({ label: g.label, rows: g.games.map((x) => x.row) }));
  if (full.length < MIN_COMPLETE_GAMES) return asTypes(rows);      // too few timelines (new patch, rare pick): the earlier grouping, so a name still exists

  const types = asTypes(timed);
  // Naive Bayes over the owned legendary items: how common the type is, times how usual each of the game's items is in it (smoothed).
  const profiles = types.map((t) => {
    const n = new Map<number, number>(); for (const r of t.rows) for (const id of owned(r)) n.set(id, (n.get(id) ?? 0) + 1);
    return { size: t.rows.length, n };
  });
  const score = (p: (typeof profiles)[number], ids: number[]) => ids.reduce((s, id) => s + Math.log(((p.n.get(id) ?? 0) + 0.5) / (p.size + 1)), Math.log(p.size));
  for (const r of rows) {
    if (ints(r.buys).length) continue;
    const ids = owned(r); if (ids.length < 3) continue;          // the same "full build" line the timeline games are held to
    let best = 0; for (let i = 1; i < profiles.length; i++) if (score(profiles[i]!, ids) > score(profiles[best]!, ids)) best = i;
    types[best]?.rows.push(r);
  }
  return types;
}
