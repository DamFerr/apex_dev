import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
/**
 * Data Dragon assets are loaded from Riot's CDN at runtime and never redistributed or bundled
 * (plan section 12, rule 6). If the CDN is unreachable the UI falls back to initials.
 */
const BASE = "https://ddragon.leagueoflegends.com";
export const useDdVersion = () => useQuery({
  queryKey: ["ddragon-version"], staleTime: Infinity, retry: 1,
  queryFn: async () => { const r = await fetch(`${BASE}/api/versions.json`); if (!r.ok) throw new Error("Data Dragon unavailable"); return (await r.json())[0] as string; },
});
export const iconUrl = (v: string, id: string) => `${BASE}/cdn/${v}/img/champion/${id}.png`;
/** Summoner profile icon (Data Dragon). */
export const profileIconUrl = (v: string, id: number) => `${BASE}/cdn/${v}/img/profileicon/${id}.png`;
export const splashUrl = (id: string) => `${BASE}/cdn/img/champion/splash/${id}_0.jpg`;

export const itemIconUrl = (v: string, id: number) => `${BASE}/cdn/${v}/img/item/${id}.png`;
/** Rune and tree icons come with a path ("perk-images/Styles/...") in runesReforged.json. */
export const runeIconUrl = (icon: string) => `${BASE}/cdn/img/${icon}`;

export interface DdChampion { id: string; key: number; name: string; tags: string[] }
/** Numeric LCU champion key to champion. Filled from Data Dragon at runtime, so every champion is known. */
export const champIndex = new Map<number, DdChampion>();
let cache: Promise<DdChampion[]> | null = null;
export function fetchDdChampions(): Promise<DdChampion[]> {
  cache ??= (async () => {
    const vs = await fetch(`${BASE}/api/versions.json`); if (!vs.ok) throw new Error("Data Dragon unavailable");
    const v = (await vs.json())[0] as string;
    const r = await fetch(`${BASE}/cdn/${v}/data/en_US/champion.json`); if (!r.ok) throw new Error("Data Dragon unavailable");
    const data = (await r.json()).data as Record<string, { id: string; key: string; name: string; tags: string[] }>;
    const list = Object.values(data).map((c) => ({ id: c.id, key: Number(c.key), name: c.name, tags: c.tags }));
    list.forEach((c) => champIndex.set(c.key, c));
    return list;
  })().catch((e) => { cache = null; throw e; });
  return cache;
}
export const useDdChampions = () => useQuery({ queryKey: ["ddragon-champions"], queryFn: fetchDdChampions, staleTime: Infinity, retry: 1 });

import { parseSummonerSpells, type RuneStyle, type SpellIcon } from "@apex/lcu-core";
let runeCache: Promise<RuneStyle[]> | null = null;
export function fetchRunes(): Promise<RuneStyle[]> {
  runeCache ??= (async () => {
    const vs = await fetch(`${BASE}/api/versions.json`); if (!vs.ok) throw new Error("Data Dragon unavailable");
    const v = (await vs.json())[0] as string;
    const r = await fetch(`${BASE}/cdn/${v}/data/en_US/runesReforged.json`); if (!r.ok) throw new Error("Data Dragon unavailable");
    return (await r.json()) as RuneStyle[];
  })().catch((e) => { runeCache = null; throw e; });
  return runeCache;
}

/**
 * Display name for a champion id from the backend or Riot ("MonkeyKing" -> "Wukong", "DrMundo" -> "Dr. Mundo", "Velkoz" -> "Vel'Koz").
 * Names come from Data Dragon; until they load (or offline) the id is shown as is.
 */
export function useChampName(): (id: string) => string {
  const list = useDdChampions().data;
  if (!list) return (id) => id;
  const byId = new Map(list.map((c) => [c.id.toLowerCase(), c.name]));
  return (id) => byId.get(id.toLowerCase()) ?? id;
}
/** The Data Dragon spelling of a champion id, ignoring case ("FiddleSticks" -> "Fiddlesticks"), so names and image files always match. Unknown ids come back unchanged. */
export function resolveChampId(id: string, list?: DdChampion[]): string {
  const lower = id.toLowerCase();
  return list?.find((c) => c.id.toLowerCase() === lower)?.id ?? id;
}

export const useRunes = () => useQuery({ queryKey: ["ddragon-runes"], queryFn: fetchRunes, staleTime: Infinity, retry: 1 });

/** Summoner spell icon file (summoner.json `image.full`) and champion ability icon files (spell images, or passive images for the passive). */
export const spellIconUrl = (v: string, image: string) => `${BASE}/cdn/${v}/img/spell/${image}`;
export const passiveIconUrl = (v: string, image: string) => `${BASE}/cdn/${v}/img/passive/${image}`;

const summonerQuery = {
  queryKey: ["ddragon-summoner"], staleTime: Infinity, retry: 1,
  queryFn: async (): Promise<unknown> => {
    const vs = await fetch(`${BASE}/api/versions.json`); if (!vs.ok) throw new Error("Data Dragon unavailable");
    const v = (await vs.json())[0] as string;
    const r = await fetch(`${BASE}/cdn/${v}/data/en_US/summoner.json`); if (!r.ok) throw new Error("Data Dragon unavailable");
    return r.json();
  },
};
/** Numeric spell id (as the League client uses it) to name and icon file, from Data Dragon's summoner.json. */
export const useSummonerSpells = () => useQuery({ ...summonerQuery, select: (j: unknown): Map<number, SpellIcon> => parseSummonerSpells(j) });

/** What the card of a summoner spell shows besides its name: `description` (markup, see `GameText`) and `cooldown` in seconds. */
export interface SpellInfo { description: string; cooldown?: string }
/** Read from the raw summoner.json: spell id to description and cooldown. */
export function parseSpellInfo(json: unknown): Map<number, SpellInfo> {
  const out = new Map<number, SpellInfo>();
  const data = (json as { data?: Record<string, { key?: string; description?: string; cooldownBurn?: string }> } | null)?.data ?? {};
  for (const x of Object.values(data)) {
    const id = Number(x?.key); if (!Number.isInteger(id) || !x.description) continue;
    out.set(id, { description: x.description, cooldown: ranks(x.cooldownBurn) });
  }
  return out;
}
/** Summoner spell id to description and cooldown. Same cached request as `useSummonerSpells`. */
export const useSpellInfo = () => useQuery({ ...summonerQuery, select: parseSpellInfo });

export type AbilitySlot = "P" | "Q" | "W" | "E" | "R";
/** One ability. `desc` is Data Dragon's description (markup, see `GameText`); `cooldown`, `cost` ("55 Mana") and `range` are the per-rank texts ("7 / 6.5 / 6"), absent when the ability has none. */
export interface AbilityIcon { name: string; image: string; passive: boolean; desc?: string; cooldown?: string; cost?: string; range?: string }
type DdSpell = { name: string; description?: string; image: { full: string }; cooldownBurn?: string; costBurn?: string; costType?: string; rangeBurn?: string };
const ranks = (burn?: string) => burn && burn !== "0" ? burn.split("/").join(" / ") : undefined;
/**
 * "55 / 60 Mana". Newer champions have a template instead of the resource name in `costType` ("{{ abilityresourcename }}"): then the champion's own
 * resource (`partype`) is used. No cost when the number is 0 or the type says "No Cost"; the number alone when no usable name is left.
 */
export function abilityCost(costBurn?: string, costType?: string, partype?: string): string | undefined {
  const n = ranks(costBurn), clean = (t?: string) => { const x = t?.trim(); return x && !x.includes("{{") ? x : undefined; };
  if (!n) return undefined;
  const type = clean(costType) ?? clean(partype);
  if (type && /^(no cost|none|no resource)$/i.test(type)) return undefined;
  return type ? `${n} ${type}` : n;
}
/** The five abilities of one champion (passive + QWER) from its Data Dragon champion file. Loaded per champion, only when an ability icon is shown. */
export const useChampionAbilities = (champion: string, enabled = true) => useQuery({
  queryKey: ["ddragon-abilities", champion], staleTime: Infinity, retry: 1, enabled,
  queryFn: async (): Promise<Record<AbilitySlot, AbilityIcon>> => {
    const vs = await fetch(`${BASE}/api/versions.json`); if (!vs.ok) throw new Error("Data Dragon unavailable");
    const v = (await vs.json())[0] as string;
    const r = await fetch(`${BASE}/cdn/${v}/data/en_US/champion/${encodeURIComponent(champion)}.json`); if (!r.ok) throw new Error("Data Dragon unavailable");
    const c = (await r.json()).data?.[champion] as { partype?: string; passive: { name: string; description?: string; image: { full: string } }; spells: DdSpell[] } | undefined;
    if (!c || c.spells?.length < 4) throw new Error("Champion data incomplete");
    const sp = (i: number): AbilityIcon => {
      const x = c.spells[i], cost = abilityCost(x.costBurn, x.costType, c.partype);
      const range = x.rangeBurn && Number(x.rangeBurn) > 0 && Number(x.rangeBurn) < 25000 ? x.rangeBurn.split("/").join(" / ") : undefined;
      return { name: x.name, image: x.image.full, passive: false, desc: x.description, cooldown: ranks(x.cooldownBurn), cost, range };
    };
    return { P: { name: c.passive.name, image: c.passive.image.full, passive: true, desc: c.passive.description }, Q: sp(0), W: sp(1), E: sp(2), R: sp(3) };
  },
});

/** One item from Data Dragon's item.json: `description` is markup (see `GameText`), `gold` the full price when it can be bought. */
export interface ItemInfo { name: string; description: string; plaintext: string; gold?: number }
const itemQuery = {
  queryKey: ["ddragon-item-data"], staleTime: Infinity, retry: 1,
  queryFn: async (): Promise<Map<number, ItemInfo>> => {
    const vs = await fetch(`${BASE}/api/versions.json`); if (!vs.ok) throw new Error("Data Dragon unavailable");
    const v = (await vs.json())[0] as string;
    const r = await fetch(`${BASE}/cdn/${v}/data/en_US/item.json`); if (!r.ok) throw new Error("Data Dragon unavailable");
    const data = (await r.json()).data as Record<string, { name: string; description?: string; plaintext?: string; gold?: { total?: number; purchasable?: boolean } }>;
    return new Map(Object.entries(data).map(([id, i]) => [Number(id), { name: i.name, description: i.description ?? "", plaintext: i.plaintext ?? "", gold: i.gold?.purchasable && (i.gold.total ?? 0) > 0 ? i.gold.total : undefined }] as const));
  },
};
/** Item id to name, description and price. One request for the whole list, shared by every item icon. */
export const useItemData = () => useQuery(itemQuery);
const namesOf = (m: Map<number, ItemInfo>) => new Map([...m].map(([id, i]) => [id, i.name] as const));
/** Item id to name (used where the backend sends only ids, like the match scoreboard). Same cached request as `useItemData`. */
export const useItemNames = () => useQuery({ ...itemQuery, select: namesOf });

/** Rune or tree id to name, icon path and (runes only) the description, from runesReforged.json. Empty until loaded. `desc` is Data Dragon's own text (long form, else short), with markup: `runeParagraphs` turns it into plain paragraphs. */
export type RuneInfo = { name: string; icon?: string; desc?: string };
export function useRuneLookup(): Map<number, RuneInfo> {
  const styles = useRunes().data;
  return useMemo(() => {
    const m = new Map<number, RuneInfo>();
    for (const st of styles ?? []) {
      m.set(st.id, { name: st.name, icon: st.icon });
      for (const sl of st.slots) for (const r of sl.runes) { const d = r as { longDesc?: string; shortDesc?: string }; m.set(r.id, { name: r.name, icon: r.icon, desc: d.longDesc || d.shortDesc || undefined }); }
    }
    return m;
  }, [styles]);
}
