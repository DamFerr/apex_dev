import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "./app";
import { openDatabase } from "./db";
import { directRead, type Read } from "./reads";
import { makeStore } from "./store";
import { fakeDD, fakeRiot, idleCollector, matchFixture, memoryCache, seededStore } from "./testkit";

/** M.7: the pieces the query workers rely on. The workers themselves need the tsx runtime, which vitest does not use. */
describe("read-only query connection (M.7)", () => {
  const dir = mkdtempSync(join(tmpdir(), "apex-reads-")), path = join(dir, "apex.db");
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("reads while the writer holds a transaction, and cannot write", () => {
    const db = openDatabase(path), writer = makeStore(db);
    writer.saveMatch(matchFixture("EUW1_1"), "EMERALD", "euw1");
    expect((db.prepare("PRAGMA journal_mode").get() as { journal_mode: string }).journal_mode).toBe("wal");
    const readerDb = openDatabase(path, undefined, true), reader = makeStore(readerDb, { readOnly: true });
    db.exec("BEGIN IMMEDIATE");
    db.exec("DELETE FROM matches");
    expect(reader.matchCount({})).toBe(1);   // the last committed state, without waiting for the writer
    db.exec("ROLLBACK");
    expect(() => readerDb.exec("DELETE FROM matches")).toThrow();
    readerDb.close(); db.close();
  });

  it("routes send their heavy queries through the injected reader", async () => {
    const store = seededStore(), riot = fakeRiot(), read = vi.fn(directRead(store) as (...a: unknown[]) => Promise<unknown>);
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, read: read as unknown as Read, collector: idleCollector(riot, store), defaultPlatform: "euw1" });
    expect((await app.inject({ method: "GET", url: "/v1/champions" })).statusCode).toBe(200);
    expect(read.mock.calls.map((c) => c[0]).sort()).toEqual(["bans", "championRows", "matchCount"]);
  });
});
