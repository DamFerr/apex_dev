/**
 * K.3: the new build block of a champion and role, as the API sends it. Groups the games into build types (`buildTypes.ts`), runs the
 * K.2 engine on every type and puts item names on it. Pure apart from a per-item-list cache of the rules.
 */
import type { BlockItem, BuildBlocks, BuildBlockType, Role } from "@apex/schema";
import type { BuildRow, ItemMeta } from "./build";
import { buildBlock } from "./buildBlock";
import { archetypeId } from "./buildKinds";
import { buildTypes } from "./buildTypes";
import { itemWpasByRules, rankBuilds, type ItemStat } from "./buildItems";
import { buildItemRules, type ItemData, type ItemRules } from "./itemRules";

const cache = new WeakMap<object, ItemRules>();
/** The item rules of a Data Dragon item list, built once per list (the loader keeps one list per run). */
export function rulesFor(items: Map<number, ItemData>): ItemRules {
  return cache.get(items) ?? (cache.set(items, buildItemRules(items)), cache.get(items)!);
}

export function buildBlocks(rows: BuildRow[], items: Map<number, ItemMeta & ItemData>, role: Role | null = null): BuildBlocks {
  const rules = rulesFor(items), name = (id: number) => items.get(id)?.name ?? `#${id}`;
  const wpas = itemWpasByRules(rows, rules);       // once over all games of the champion and role: a small type alone is too noisy
  const item = (s: ItemStat): BlockItem => ({ ...s, name: name(s.id) });
  const types: BuildBlockType[] = buildTypes(rows, items, rules).map((g) => {
    const b = buildBlock(g.rows, rules, wpas, role);
    return {
      id: archetypeId(g.label), label: g.label, games: b.games, wins: b.wins, timelineGames: b.timelineGames,
      starter: b.starter && { ...b.starter, items: b.starter.items.map((i) => ({ ...i, name: name(i.id) })) },
      order: b.order && { ...b.order, slots: b.order.slots.map((s) => ({ ...s, name: name(s.shownId ?? s.id) })), steps: b.order.steps.map((s) => ({ ...s, name: name(s.shownId ?? s.id) })) },
      items: { restSlots: b.items.restSlots, rest: b.items.rest.map(item), bootsOptions: b.items.bootsOptions.map(item), situational: b.items.situational.map(item) },
      spellPairs: b.spellPairs, skillOrder: b.skillOrder, keystones: b.keystones, runePages: b.runePages,
    };
  });
  const ids = (sort: "common" | "winrate") => rankBuilds(types, sort).map((t) => t.id);
  return { types: rankBuilds(types, "common"), order: { common: ids("common"), winrate: ids("winrate") } };
}
