import type { ChampionBuild, SpellPairStat } from "@apex/schema";
import type { ImportStep } from "./importSummary";
import { customPerkIds, DEFAULT_VARIANT_SORT, pageBuild, spellPairsOf, type CustomRunes, type PageCore } from "@apex/lcu-core";

/**
 * What you picked on the setup page, as indexes into the lists the page shows (same order as the champion page):
 * `variantId` = build type (AP / AD / Tank ...), `runePage` = n-th rune page of that build, `spellPair` = n-th spell pair.
 * `customRunes` = a rune page made by hand (K.6b); once COMPLETE it wins over `runePage`, until then the page chosen before stays what is written.
 * Anything missing or out of range falls back to the default, so a stale choice (another champion, new patch) can never break an import.
 */
export interface PickSetup { variantId?: string; runePage?: number; spellPair?: number; customRunes?: CustomRunes }
/** What the rune and spell choice is made from. */
export type SetupCore = Pick<PageCore, "runePages" | "spells" | "spellPairs">;
export type RuneStat = PageCore["runePages"][number];
export interface ResolvedSetup {
  /** The build type in use (null = the champion has no variants). */
  variantId: string | null; core: SetupCore | null;
  /** null = write class-based defaults (rune page) or role defaults (spells): no choice made and not enough collected games. */
  rune: RuneStat | null; spell: SpellPairStat | null;
  /** true = `rune` is your own complete custom page (no collected games behind it); absent otherwise. */
  custom?: true;
}
const at = <T,>(list: readonly T[], i: number | undefined): T | undefined => (i !== undefined && Number.isInteger(i) && i >= 0 && i < list.length ? list[i] : undefined);

/**
 * The rune page and spell pair an import writes. The default is the top one of the best build type, and only if it has `minGames` collected games
 * (below that Apex says so and uses its defaults). An explicit choice is always honoured, even a small sample: you saw the games count on the page.
 */
export function resolveSetup(build: ChampionBuild | null, sel: PickSetup = {}, minGames = 10): ResolvedSetup {
  if (!build) return { variantId: null, core: null, rune: null, spell: null };
  // The build block's types when the backend sends them (what the pages show; default: the most common one), else the older variants.
  const type = build.blocks?.types.find((t) => t.id === sel.variantId) ?? build.blocks?.types[0];
  const old = type ? null : pageBuild(build, DEFAULT_VARIANT_SORT, sel.variantId);
  const core: SetupCore = type ? { runePages: type.runePages, spells: null, spellPairs: type.spellPairs } : old!.core, pairs = spellPairsOf(core);
  const top = core.runePages[0], topPair = pairs[0];
  const perks = sel.customRunes ? customPerkIds(sel.customRunes) : null;   // null while the custom page is incomplete: the earlier choice stays in force
  const custom: RuneStat | null = sel.customRunes && perks ? { primaryStyleId: sel.customRunes.primaryStyleId, subStyleId: sel.customRunes.subStyleId, perkIds: perks, games: 0, wins: 0 } : null;
  return {
    variantId: type?.id ?? old?.variant?.id ?? null, core, ...(custom ? { custom: true as const } : {}),
    rune: custom ?? at(core.runePages, sel.runePage) ?? (top && top.games >= minGames ? top : null),
    spell: at(pairs, sel.spellPair) ?? (topPair && topPair.games >= minGames ? topPair : null),
  };
}

/** What the rune choice writes, as one comparable string: a complete custom page, else the chosen collected page. An incomplete custom page changes nothing yet. */
const runeKey = (s: PickSetup): string => { const p = s.customRunes && customPerkIds(s.customRunes); return p ? `c:${s.customRunes!.primaryStyleId}:${s.customRunes!.subStyleId}:${p.join()}` : `r:${s.runePage}`; };

/**
 * Which parts of the import a change of choice touches, so a click writes only that (a rune click never rewrites spells or item sets).
 * A new build type changes both the rune page and the spell pair. The item sets never depend on the choice (every build type is written).
 */
export function changedSteps(prev: PickSetup, next: PickSetup): ImportStep[] {
  const variant = prev.variantId !== next.variantId, steps: ImportStep[] = [];
  // A custom page that is still being made (a tree was just changed) writes nothing: it must not overwrite what is in the client with the collected page.
  const editing = !!next.customRunes && !customPerkIds(next.customRunes);
  if (variant || (!editing && runeKey(prev) !== runeKey(next))) steps.push("runes");
  if (variant || prev.spellPair !== next.spellPair) steps.push("spells");
  return steps;
}
