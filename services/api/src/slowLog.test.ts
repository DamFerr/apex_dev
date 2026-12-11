import { describe, expect, it, vi } from "vitest";
import { buildApp } from "./app";
import { slowHandlerLine, timeSql, watchEventLoop } from "./slowLog";
import { DatabaseSync } from "./sqlite";
import { fakeDD, fakeRiot, idleCollector, memoryCache, seededStore } from "./testkit";

describe("slow handler and event loop logging (M.5)", () => {
  it("formats a slow handler line and stays silent for a fast one", () => {
    expect(slowHandlerLine("GET", "/v1/champions/Ahri/patches?patch=all", 53_200)).toBe("SLOW handler 53.2 s GET /v1/champions/Ahri/patches?patch=all");
    expect(slowHandlerLine("GET", "/health", 40)).toBeUndefined();
    expect(slowHandlerLine("GET", "/x", 1500, 1000)).toContain("SLOW handler 1.5 s");
  });
  it("logs the route that is slower than the limit, not the fast ones", async () => {
    const store = seededStore(), riot = fakeRiot(), lines: string[] = [];
    const app = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1", slowLogMs: -1, log: (l) => lines.push(l) });
    await app.inject({ method: "GET", url: "/v1/filters" });
    expect(lines.some((l) => l.startsWith("SLOW handler") && l.endsWith("GET /v1/filters"))).toBe(true);
    const quiet: string[] = [], app2 = await buildApp({ riot, cache: memoryCache(), dd: fakeDD, store, collector: idleCollector(riot, store), defaultPlatform: "euw1", log: (l) => quiet.push(l) });
    await app2.inject({ method: "GET", url: "/v1/filters" });
    expect(quiet).toEqual([]);   // default limit 2 s
  });
  it("reports an event loop that was blocked, and only then", () => {
    vi.useFakeTimers();
    let t = 0; const lines: string[] = [], timer = watchEventLoop((l) => lines.push(l), { everyMs: 500, warnMs: 3000, clock: () => t });
    t += 500; vi.advanceTimersByTime(500); expect(lines).toEqual([]);              // on time
    t += 54_000; vi.advanceTimersByTime(500); expect(lines).toEqual(["LOOP BLOCKED 53.5 s (see the SLOW lines just before this one)"]);
    clearInterval(timer); vi.useRealTimers();
  });
  it("names a slow SQL statement (all, get, run and exec) and keeps results unchanged", () => {
    const lines: string[] = [], db = timeSql(new DatabaseSync(":memory:"), (l) => lines.push(l), -1);
    db.exec("CREATE TABLE t (a INTEGER)");
    db.prepare("INSERT INTO t VALUES (?)").run(7);
    expect(db.prepare("SELECT a FROM t").all()).toEqual([{ a: 7 }]);
    expect((db.prepare("SELECT COUNT(*) n\n FROM t").get() as { n: number }).n).toBe(1);
    expect(lines.length).toBe(4);
    expect(lines.every((l) => l.startsWith("SLOW SQL "))).toBe(true);
    expect(lines.some((l) => l.endsWith("SELECT COUNT(*) n FROM t"))).toBe(true);   // whitespace collapsed
    const quiet: string[] = [], db2 = timeSql(new DatabaseSync(":memory:"), (l) => quiet.push(l));   // default limit 1 s
    db2.exec("CREATE TABLE t (a INTEGER)"); db2.prepare("SELECT * FROM t").all();
    expect(quiet).toEqual([]);
  });
});
