import { describe, expect, it } from "vitest";
import { isFinished, isSupportUpgrade, type ItemMeta } from "./build";

// The three quest-line items and the five free upgrades, as Data Dragon holds them: cheap or free, no tags that say "support item".
const meta = (name: string, total: number, extra: Partial<ItemMeta> = {}): ItemMeta => ({ name, total, hasUpgrade: false, tags: [], ...extra });
const items = new Map<number, ItemMeta>([
  [3865, meta("World Atlas", 400, { hasUpgrade: true })], [3866, meta("Runic Compass", 400, { hasUpgrade: true })], [3867, meta("Bounty of Worlds", 400, { hasUpgrade: true })],
  [3869, meta("Celestial Opposition", 0, { tags: ["Health", "ManaRegen"] })], [3870, meta("Dream Maker", 0)], [3871, meta("Zaz\u2019Zak's Realmspike", 0, { tags: ["SpellDamage"] })],
  [3876, meta("Solstice Sleigh", 0)], [3877, meta("Bloodsong", 0)],
  [3190, meta("Locket of the Iron Solari", 2200, { tags: ["Armor", "SpellBlock", "Health"] })], [6617, meta("Moonstone Renewer", 2200, { tags: ["Health", "SpellDamage"] })],
  [3107, meta("Redemption", 2300, { tags: ["Health"] })], [3020, meta("Sorcerer's Shoes", 1100, { boots: true, hasUpgrade: true })],
]);

describe("support upgrades are finished items", () => {
  it("counts the five upgrades even though they cost little or nothing", () => {
    for (const id of [3869, 3870, 3871, 3876, 3877]) { expect(isSupportUpgrade(items.get(id))).toBe(true); expect(isFinished(items.get(id))).toBe(true); }
  });
  it("matches by name whatever the case or apostrophe, so a curly apostrophe still counts", () => {
    expect(isSupportUpgrade(meta("ZAZ'ZAK\u2019S  REALMSPIKE", 0))).toBe(true);
    expect(isSupportUpgrade(meta("Zazzaks Realmspike", 0))).toBe(true);
  });
  it("never counts the quest line itself (it transforms) or unknown cheap items", () => {
    for (const id of [3865, 3866, 3867]) { expect(isSupportUpgrade(items.get(id))).toBe(false); expect(isFinished(items.get(id))).toBe(false); }
    expect(isFinished(meta("Some Component", 800))).toBe(false);
    expect(isFinished(undefined)).toBe(false);
  });
  it("keeps the old rule for everything else (2000+ gold, no upgrade, not boots)", () => {
    expect(isFinished(items.get(3190))).toBe(true);
    expect(isFinished(items.get(3020))).toBe(false);
    expect(isFinished(meta("Pricey Component", 2500, { hasUpgrade: true }))).toBe(false);
  });
});
