import { DatabaseSync } from "./sqlite";
import { describe, expect, it } from "vitest";
import { Collector, type CollectorConfig } from "./collector";
import { fakeRiot } from "./testkit";
import { makeStore } from "./store";

const cfg: CollectorConfig = { platforms: ["euw1"], tiers: ["EMERALD"], pages: 1, matchesPerPlayer: 6, recrawlMs: 1000, concurrency: 2 };
/** A collector whose Riot call hangs until `release()`, like a slow real request that a stop has to wait for. */
function slow() {
  const riot = fakeRiot(); let release = () => {}; const gate = new Promise<void>((r) => { release = r; }); let t = 10_000;
  riot.ladder = async () => { await gate; return []; };
  const c = new Collector(riot, makeStore(new DatabaseSync(":memory:")), cfg, () => t, async () => { t += 250; await new Promise((r) => setImmediate(r)); });
  return { c, release };
}
const tick = () => new Promise((r) => setTimeout(r, 20));

describe("Collector stop is instant", () => {
  it("reports paused at once while workers are still finishing their Riot call", async () => {
    const { c, release } = slow(); c.start(); await tick();
    c.stop();
    expect(c.status.running).toBe(false);          // no waiting for the hanging request
    release(); await c.halt();
  });
  it("a start during the wind-down resumes afterwards, with the same number of workers", async () => {
    const { c, release } = slow(); c.start(); await tick();
    c.stop(); c.start();                            // resume while the old workers are still busy
    expect(c.status.running).toBe(true);
    release(); await tick(); await tick();
    expect(c.status.running).toBe(true);            // restarted by itself once the old workers ended
    expect((c as unknown as { loops: unknown[] }).loops).toHaveLength(cfg.concurrency);
    await c.halt();
  });
  it("a stop after that cancels the pending restart", async () => {
    const { c, release } = slow(); c.start(); await tick();
    c.stop(); c.start(); c.stop();
    release(); await tick(); await tick();
    expect(c.status.running).toBe(false);
  });
});
