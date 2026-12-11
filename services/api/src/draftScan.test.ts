import { describe, expect, it } from "vitest";
import { DatabaseSync } from "./sqlite";
import { makeStore } from "./store";
import { matchFixture } from "./testkit";

/** M.9: one pair join feeds both `matchups` and `roleMatchups`; the covering indexes must be the ones the heavy queries use. */
describe("draft scan (M.9)", () => {
  const setup = () => {
    const db = new DatabaseSync(":memory:"), store = makeStore(db);
    for (let n = 0; n < 24; n++) store.saveMatch(matchFixture(`NA1_${n}`, { gameVersion: "26.21.9.9", gameEndTimestamp: 1_600_000_000_000 + n }, n % 3 !== 0), "DIAMOND", "na1");
    return { db, store, f: { patches: store.recentPatches() } };
  };
  const key = (r: unknown[]) => JSON.stringify(r);

  it("gives the same lane matchups as the old separate query", () => {
    const { db, store, f } = setup(), min = 1, ph = f.patches.map(() => "?").join(",");
    const old = db.prepare(`SELECT a.champion x, b.champion y, COUNT(*) g, SUM(a.win) w FROM participants a JOIN participants b ON a.match_id = b.match_id AND a.champion < b.champion
      AND a.team <> b.team AND a.role IS NOT NULL AND a.role = b.role JOIN matches m ON m.id = a.match_id WHERE 1=1 AND m.patch IN (${ph}) GROUP BY a.champion, b.champion HAVING g >= ${min}`).all(...f.patches) as { x: string; y: string; g: number; w: number }[];
    const d = store.draftStats(f, min);
    expect(old.length).toBeGreaterThan(0);
    expect(d.matchups.map(key).sort()).toEqual(old.map((o) => key([o.x, o.y, o.g, o.w])).sort());
    expect(d.roleMatchups.length).toBeGreaterThan(0);
  });

  it("applies the minimum games to the sum over roles and to each role", () => {
    const { store, f } = setup(), loose = store.draftStats(f, 1), strict = store.draftStats(f, 3);
    expect(strict.matchups.every((m) => m[2] >= 3)).toBe(true);
    expect(strict.roleMatchups.every((m) => m[3] >= 3)).toBe(true);
    expect(strict.matchups.length).toBeLessThanOrEqual(loose.matchups.length);
  });

  it("reads composition profiles and ban counts from covering indexes", () => {
    const { db } = setup();
    const plan = (sql: string) => (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail).join(" | ");
    expect(plan("SELECT p.champion, SUM(p.dmg_p) FROM participants p INDEXED BY p_comp_cover JOIN matches m ON m.id = p.match_id WHERE p.dmg_p IS NOT NULL AND p.dmg_m IS NOT NULL AND p.dmg_t IS NOT NULL GROUP BY p.champion, p.role")).toContain("COVERING INDEX p_comp_cover");
    expect(plan("SELECT m.patch, b.champion_key, COUNT(*) FROM bans b JOIN matches m ON m.id = b.match_id WHERE m.patch IN ('x') GROUP BY m.patch, b.champion_key")).toContain("COVERING INDEX b_cover");
  });
});
