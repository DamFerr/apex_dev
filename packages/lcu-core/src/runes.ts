/** Builds a rune page payload for the League client from Data Dragon rune trees. Pure, so it is unit tested. */
export interface RuneStyle { id: number; key: string; name: string; icon?: string; slots: { runes: { id: number; name: string; icon?: string }[] }[] }
export interface RunePage { name: string; primaryStyleId: number; subStyleId: number; selectedPerkIds: number[]; current: boolean }

/** Apex only ever creates or overwrites pages whose name starts with this prefix. */
export const RUNE_PAGE_PREFIX = "Apex: ";
/** Adaptive Force, Adaptive Force, Health. Stat shard ids are not in Data Dragon's rune trees. */
export const SHARDS = [5008, 5008, 5011];
/** Stat shard ids (not part of Data Dragon's rune trees) and their in-game names. */
export const SHARD_NAMES: Record<number, string> = { 5001: "Scaling Health", 5002: "Armor", 5003: "Magic Resist", 5005: "Attack Speed", 5007: "Ability Haste", 5008: "Adaptive Force", 5010: "Move Speed", 5011: "Health", 5013: "Tenacity and Slow Resist" };
/**
 * The options of each stat shard row (offense, flex, defense), for showing the chosen shard among the others. Written from the game's current
 * shard layout; the UI always adds the shard a page really uses if it is not listed, so a change by Riot cannot hide a chosen shard.
 */
export const SHARD_ROWS: number[][] = [[5008, 5005, 5007], [5008, 5010, 5001], [5011, 5013, 5001]];
/**
 * Stat shard icon files under Data Dragon's `cdn/img/` (shard ids are not in runesReforged.json). Keyed like SHARD_NAMES.
 * If a file is ever missing the UI falls back to the shard's name, so a wrong entry degrades to text and never breaks a screen.
 */
export const SHARD_ICONS: Record<number, string> = {
  5001: "perk-images/StatMods/StatModsHealthScalingIcon.png", 5002: "perk-images/StatMods/StatModsArmorIcon.png", 5003: "perk-images/StatMods/StatModsMagicResIcon.png",
  5005: "perk-images/StatMods/StatModsAttackSpeedIcon.png", 5007: "perk-images/StatMods/StatModsCDRScalingIcon.png", 5008: "perk-images/StatMods/StatModsAdaptiveForceIcon.png",
  5010: "perk-images/StatMods/StatModsMovementSpeedIcon.png", 5011: "perk-images/StatMods/StatModsHealthPlusIcon.png", 5013: "perk-images/StatMods/StatModsTenacityIcon.png",
};
const PRIMARY_BY_TAG: Record<string, string> = { Mage: "Sorcery", Marksman: "Precision", Assassin: "Domination", Fighter: "Precision", Tank: "Resolve", Support: "Resolve" };

/**
 * Default recommendation: a valid page chosen by champion class (first rune of each row).
 * Win-rate-based pages will replace this once build data is collected; the write path to the client stays the same.
 */
export function buildRunePage(styles: RuneStyle[], tags: string[], champion: string): RunePage {
  const byKey = (k: string) => styles.find((s) => s.key === k);
  const primary = byKey(PRIMARY_BY_TAG[tags[0]] ?? "Precision") ?? styles[0];
  const secondary = byKey(primary?.key === "Inspiration" ? "Resolve" : "Inspiration") ?? styles.find((s) => s.id !== primary?.id);
  if (!primary || !secondary) throw new Error("Rune data incomplete");
  const first = (s: RuneStyle, row: number) => s.slots[row]?.runes[0]?.id;
  const ids = [0, 1, 2, 3].map((i) => first(primary, i)).concat([1, 2].map((i) => first(secondary, i)), SHARDS);
  if (ids.some((x) => x === undefined)) throw new Error("Rune data incomplete");
  return { name: `${RUNE_PAGE_PREFIX}${champion}`.slice(0, 25), primaryStyleId: primary.id, subStyleId: secondary.id, selectedPerkIds: ids as number[], current: true };
}

/**
 * A rune page from a collected setup (see ChampionBuild.runePages). Same name prefix and "current" flag as the default page,
 * so it overwrites the same "Apex: " page. Throws on a malformed page rather than sending nonsense to the client.
 */
export function runePageFromStat(stat: { primaryStyleId: number; subStyleId: number; perkIds: number[] }, champion: string): RunePage {
  const ids = stat.perkIds;
  if (ids.length !== 9 || new Set(ids.slice(0, 6)).size !== 6 || ids.some((x) => !Number.isInteger(x) || x <= 0) || stat.primaryStyleId === stat.subStyleId) throw new Error("Rune page data is invalid");
  return { name: `${RUNE_PAGE_PREFIX}${champion}`.slice(0, 25), primaryStyleId: stat.primaryStyleId, subStyleId: stat.subStyleId, selectedPerkIds: ids, current: true };
}

/** A rune page as the client lists it (/lol-perks/v1/pages); only the fields Apex needs. */
export interface ClientRunePage { id: number; name: string; isEditable: boolean; current?: boolean }

/**
 * Which of the client's rune pages is "the" Apex page: the one to overwrite, and the extra Apex pages to delete, so there is never more than one
 * "Apex: ..." page (older versions, or two imports at once, could leave several). The page that is currently selected wins, else the first one.
 * Pages that are not editable or do not start with the prefix are never touched.
 */
export function planApexRunePages(pages: ClientRunePage[]): { keep: number | null; remove: number[] } {
  const mine = pages.filter((p) => p.isEditable && p.name.startsWith(RUNE_PAGE_PREFIX));
  const keep = mine.find((p) => p.current) ?? mine[0];
  return { keep: keep?.id ?? null, remove: mine.filter((p) => p !== keep).map((p) => p.id) };
}

/**
 * A rune page you are making by hand on the setup page (K.6b). `secondary` is kept in pick order (oldest first) with the row each rune sits in,
 * because the game's rule is "2 runes from DIFFERENT rows": a third pick drops the oldest one, a pick in an already used row replaces that row.
 * Empty slots are `null`: a page is only written once it is complete (`customPerkIds` returns null until then).
 */
export interface CustomRunes {
  primaryStyleId: number; subStyleId: number;
  /** One rune per row of the primary tree: keystone, then 3 rows. */
  primary: (number | null)[];
  secondary: { id: number; row: number }[];
  /** One shard per row (offense, flex, defense). */
  shards: (number | null)[];
}

/** Starts a custom page from a collected page (so the first click changes one rune of a full page). null when the page does not fit the rune trees (stale data). */
export function customFromPage(page: { primaryStyleId: number; subStyleId: number; perkIds: number[] }, styles: RuneStyle[]): CustomRunes | null {
  const sub = styles.find((s) => s.id === page.subStyleId), ids = page.perkIds;
  if (!sub || ids.length !== 9 || page.primaryStyleId === page.subStyleId) return null;
  const secondary: CustomRunes["secondary"] = [];
  for (const id of ids.slice(4, 6)) { const row = sub.slots.findIndex((s, i) => i >= 1 && s.runes.some((r) => r.id === id)); if (row < 0) return null; secondary.push({ id, row }); }
  return { primaryStyleId: page.primaryStyleId, subStyleId: page.subStyleId, primary: ids.slice(0, 4), secondary, shards: ids.slice(6, 9) };
}

/** Another primary tree: its 4 runes are empty again. Choosing the secondary tree as primary swaps the two trees (secondary emptied). */
export function setPrimaryStyle(c: CustomRunes, styles: RuneStyle[], styleId: number): CustomRunes {
  if (styleId === c.primaryStyleId || !styles.some((s) => s.id === styleId)) return c;
  const swap = styleId === c.subStyleId;
  return { ...c, primaryStyleId: styleId, subStyleId: swap ? c.primaryStyleId : c.subStyleId, primary: [null, null, null, null], secondary: swap ? [] : c.secondary };
}

/** Another secondary tree (never the primary one): its 2 runes are empty again. */
export function setSecondaryStyle(c: CustomRunes, styles: RuneStyle[], styleId: number): CustomRunes {
  if (styleId === c.subStyleId || styleId === c.primaryStyleId || !styles.some((s) => s.id === styleId)) return c;
  return { ...c, subStyleId: styleId, secondary: [] };
}

/** Sets the rune of one row (0 = keystone) of the primary tree. Ignores a rune that is not in that row of the tree. */
export function pickPrimary(c: CustomRunes, styles: RuneStyle[], row: number, id: number): CustomRunes {
  if (!styles.find((s) => s.id === c.primaryStyleId)?.slots[row]?.runes.some((r) => r.id === id) || row < 0 || row > 3) return c;
  return { ...c, primary: c.primary.map((x, i) => (i === row ? id : x)) };
}

/** Picks a rune of the secondary tree (rows 1 to 3 of it). Same row as an earlier pick: replaces it. Third row: the oldest pick goes. */
export function pickSecondary(c: CustomRunes, styles: RuneStyle[], id: number): CustomRunes {
  const row = styles.find((s) => s.id === c.subStyleId)?.slots.findIndex((s, i) => i >= 1 && s.runes.some((r) => r.id === id)) ?? -1;
  if (row < 0) return c;
  return { ...c, secondary: [...c.secondary.filter((x) => x.row !== row), { id, row }].slice(-2) };
}

/** Sets the shard of one row (0 offense, 1 flex, 2 defense) to one of the options of that row. */
export function pickShard(c: CustomRunes, row: number, id: number): CustomRunes {
  if (!SHARD_ROWS[row]?.includes(id)) return c;
  return { ...c, shards: c.shards.map((x, i) => (i === row ? id : x)) };
}

/** How many picks are still missing (0 = complete). */
export const customMissing = (c: CustomRunes): number => c.primary.filter((x) => x === null).length + Math.max(0, 2 - c.secondary.length) + c.shards.filter((x) => x === null).length;

/** The 9 perk ids in the client's order (4 primary, 2 secondary by row, 3 shards), or null while the page is incomplete or breaks the rules. */
export function customPerkIds(c: CustomRunes): number[] | null {
  if (c.primaryStyleId === c.subStyleId || c.primary.length !== 4 || c.shards.length !== 3 || customMissing(c) > 0 || c.secondary.length !== 2 || c.secondary[0]!.row === c.secondary[1]!.row) return null;
  const ids = [...(c.primary as number[]), ...[...c.secondary].sort((a, b) => a.row - b.row).map((x) => x.id), ...(c.shards as number[])];
  return new Set(ids.slice(0, 6)).size === 6 ? ids : null;
}
