import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { workerReads, type ReadJob } from "./reads";

/** A fake worker that keeps each job until the test answers it. */
class FakeWorker extends EventEmitter {
  jobs: ReadJob[] = [];
  postMessage(job: ReadJob) { this.jobs.push(job); }
  answer(value: unknown) { const job = this.jobs.shift()!; this.emit("message", { id: job.id, value }); }
  ref() {} unref() {} async terminate() { return 0; }
}

describe("U.3 read pool lanes", () => {
  const setup = () => { const made: FakeWorker[] = [], pool = workerReads("x.db", 2, 1, () => { const w = new FakeWorker(); made.push(w); return w as never; }); return { made, pool }; };

  it("a per-player read is served at once while both heavy workers are busy", async () => {
    const { made, pool } = setup();
    const scans = [pool.read("championRows", {}), pool.read("bans", {})];
    const mine = pool.read("playerGames", "puuid", 0);
    expect(made.length).toBe(3);   // two heavy workers and one reserved light worker
    expect(made.filter((w) => w.jobs.length).map((w) => w.jobs[0]!.name).sort()).toEqual(["bans", "championRows", "playerGames"]);
    made.find((w) => w.jobs[0]?.name === "playerGames")!.answer(["row"]);
    expect(await mine).toEqual(["row"]);   // answered although the scans have not finished
    for (const w of made) if (w.jobs.length) w.answer([]);
    await Promise.all(scans);
  });

  it("heavy reads never take the light worker, and each lane keeps its order", async () => {
    const { made, pool } = setup();
    const a = pool.read("championRows", {}), b = pool.read("bans", {}), c = pool.read("matchCount", {});
    expect(made.length).toBe(2);   // the third heavy read waits; the light worker is not used for it
    made[0]!.answer(1); await a;
    expect(made[0]!.jobs.map((j) => j.name)).toEqual(["matchCount"]);
    made[0]!.answer(3); made[1]!.answer(2);
    expect(await Promise.all([b, c])).toEqual([2, 3]);
  });

  it("close rejects whatever is still waiting in either lane", async () => {
    const { pool } = setup();
    pool.read("championRows", {}); pool.read("bans", {}); pool.read("playerGames", "p", 0);   // these three are running
    const waiting = [pool.read("matchCount", {}), pool.read("playerGoldDiffs", "p", 0)];      // one waits per lane
    const settled = waiting.map((p) => p.then(() => "ok", (e: Error) => e.message));
    await pool.close();
    expect(await Promise.all(settled)).toEqual(["Query workers are closed", "Query workers are closed"]);
  });
});
