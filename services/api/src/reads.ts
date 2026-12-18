import { Worker } from "node:worker_threads";
import type { Store } from "./store";

/**
 * M.7: SQLite in Node is synchronous, so a slow query on the main thread froze every request, /health included. The heavy read queries therefore
 * go through `read`: the server runs them on worker threads (`workerReads`), tests and tools run them in place (`directRead`).
 * Only methods that read, and that do not depend on the store's remembered patch list (a worker's copy would go stale), belong here.
 */
export type ReadName = "championRows" | "bans" | "matchCount" | "items" | "buildRows" | "keystones" | "matchups" | "relations" | "laneDiffs" | "championLengths"
  | "championRowsByPatch" | "matchesByPatch" | "bansByPatch" | "draftStats" | "radarTable" | "averages" | "playerGames" | "playerGoldDiffs";
export type Read = <K extends ReadName>(name: K, ...args: Parameters<Store[K]>) => Promise<ReturnType<Store[K]>>;
export const runRead = (store: Store, name: ReadName, args: unknown[]): unknown => (store[name] as (...a: unknown[]) => unknown).apply(store, args);
export const directRead = (store: Store): Read => (async (name: ReadName, ...args: unknown[]) => runRead(store, name, args)) as Read;

export interface ReadJob { id: number; name: ReadName; args: unknown[] }
export type ReadReply = { id: number; value: unknown } | { id: number; error: string };
type Pending = ReadJob & { resolve: (value: unknown) => void; reject: (error: Error) => void };

/**
 * U.3: the small per-player reads. They must never wait behind a heavy scan: on the VPS a profile's `/matches` waited 5.5 s in the queue while `/v1/champions`
 * (two scans of 2 to 4 s) held both workers. So they get their own reserved worker(s); the heavy reads keep the others.
 */
export const LIGHT_READS: readonly ReadName[] = ["playerGames", "playerGoldDiffs"];
type WorkerLike = Pick<Worker, "postMessage" | "terminate" | "ref" | "unref" | "on">;

/**
 * A small pool: each worker runs one query at a time, the rest wait in order. Two lanes: `size` workers for the heavy reads, `lightSize` for `LIGHT_READS`.
 * A worker that dies fails only its own query and is replaced. An idle worker does not keep the process alive.
 * `make` creates a worker (tests pass a fake one; the workers need the tsx runtime, which vitest does not use).
 */
export function workerReads(dbPath: string, size = 2, lightSize = 1, make: (dbPath: string) => WorkerLike = (path) => new Worker(new URL("./readWorker.ts", import.meta.url), { workerData: { dbPath: path } })): { read: Read; close: () => Promise<void> } {
  const queues = { light: [] as Pending[], heavy: [] as Pending[] }, busy = new Map<WorkerLike, Pending | undefined>(), laneOf = new Map<WorkerLike, "light" | "heavy">();
  let nextId = 0, closed = false;
  function spawn(lane: "light" | "heavy"): WorkerLike {
    const w = make(dbPath);
    busy.set(w, undefined); laneOf.set(w, lane);
    w.on("message", (reply: ReadReply) => {
      const job = busy.get(w); busy.set(w, undefined); w.unref();
      if (job) { if ("error" in reply) job.reject(new Error(reply.error)); else job.resolve(reply.value); }
      pump();
    });
    const lost = (why: string) => {
      if (!busy.has(w)) return;   // already handled ("error" is followed by "exit")
      const job = busy.get(w); busy.delete(w); laneOf.delete(w);
      if (!closed) console.error(`Query worker stopped: ${why}`);
      job?.reject(new Error(`Query worker stopped: ${why}`));
      pump();
    };
    w.on("error", (e: Error) => lost(e.message));
    w.on("exit", (code: number) => lost(`exit code ${code}`));
    return w;
  }
  function pump(): void {
    for (const lane of ["light", "heavy"] as const) {
      const queue = queues[lane], cap = lane === "light" ? lightSize : size;
      while (queue.length && !closed) {
        const mine = [...busy].filter(([w]) => laneOf.get(w) === lane);
        const idle = mine.find(([, job]) => !job)?.[0] ?? (mine.length < cap ? spawn(lane) : undefined);
        if (!idle) break;
        const job = queue.shift()!;
        busy.set(idle, job); idle.ref();
        idle.postMessage({ id: job.id, name: job.name, args: job.args } satisfies ReadJob);
      }
    }
  }
  const read = ((name: ReadName, ...args: unknown[]) => new Promise((resolve, reject) => {
    if (closed) return reject(new Error("Query workers are closed"));
    queues[LIGHT_READS.includes(name) ? "light" : "heavy"].push({ id: ++nextId, name, args, resolve: resolve as Pending["resolve"], reject }); pump();
  })) as Read;
  return { read, close: async () => { closed = true; for (const job of [...queues.light.splice(0), ...queues.heavy.splice(0)]) job.reject(new Error("Query workers are closed")); await Promise.all([...busy.keys()].map((w) => w.terminate())); } };
}
