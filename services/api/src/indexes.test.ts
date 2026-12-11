import { describe, expect, it } from "vitest";
import { DatabaseSync } from "./sqlite";
import { makeStore } from "./store";

/** M.8: the covering indexes replace the single-column ones, on a new database and on an existing one. */
describe("covering indexes (M.8)", () => {
  const names = (db: DatabaseSync) => (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as { name: string }[]).map((r) => r.name);
  const check = (db: DatabaseSync) => {
    expect(names(db)).toEqual(expect.arrayContaining(["p_match_cover", "p_champ_cover", "m_filter", "b_cover", "p_comp_cover"]));
    for (const old of ["p_match", "p_champ", "m_patch", "b_match"]) expect(names(db)).not.toContain(old);
  };

  it("creates them on a new database", () => {
    const db = new DatabaseSync(":memory:"); makeStore(db);
    check(db);
  });

  it("upgrades an existing database and answers the champion pairs from the index alone", () => {
    const db = new DatabaseSync(":memory:"); makeStore(db);
    db.exec("DROP INDEX p_match_cover; CREATE INDEX p_match ON participants(match_id); CREATE INDEX p_champ ON participants(champion); CREATE INDEX m_patch ON matches(patch)");
    makeStore(db);
    check(db);
    const plan = db.prepare("EXPLAIN QUERY PLAN SELECT b.champion, COUNT(*), SUM(a.win) FROM participants a JOIN participants b ON a.match_id = b.match_id AND a.team <> b.team AND b.role = a.role WHERE a.champion = ? AND a.role = ? GROUP BY b.champion").all("Ahri", "MID") as { detail: string }[];
    expect(plan.filter((r) => r.detail.includes("COVERING INDEX")).length).toBe(2);
  });
});
