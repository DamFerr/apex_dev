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
 * A small pool: each worker runs one query at a time, the rest wait in order. A worker that dies fails only its own query and is replaced.
 * An idle worker does not keep the process alive.
 */
export function workerReads(dbPath: string, size = 2): { read: Read; close: () => Promise<void> } {
  const queue: Pending[] = [], busy = new Map<Worker, Pending | undefined>();
  let nextId = 0, closed = false;
  function spawn(): Worker {
    const w = new Worker(new URL("./readWorker.ts", import.meta.url), { workerData: { dbPath } });
    busy.set(w, undefined);
    w.on("message", (reply: ReadReply) => {
      const job = busy.get(w); busy.set(w, undefined); w.unref();
      if (job) { if ("error" in reply) job.reject(new Error(reply.error)); else job.resolve(reply.value); }
      pump();
    });
    const lost = (why: string) => {
      if (!busy.has(w)) return;   // already handled ("error" is followed by "exit")
      const job = busy.get(w); busy.delete(w);
      if (!closed) console.error(`Query worker stopped: ${why}`);
      job?.reject(new Error(`Query worker stopped: ${why}`));
      pump();
    };
    w.on("error", (e) => lost(e.message));
    w.on("exit", (code) => lost(`exit code ${code}`));
    return w;
  }
  function pump(): void {
    while (queue.length && !closed) {
      const idle = [...busy].find(([, job]) => !job)?.[0] ?? (busy.size < size ? spawn() : undefined);
      if (!idle) return;
      const job = queue.shift()!;
      busy.set(idle, job); idle.ref();
      idle.postMessage({ id: job.id, name: job.name, args: job.args } satisfies ReadJob);
    }
  }
  const read = ((name: ReadName, ...args: unknown[]) => new Promise((resolve, reject) => {
    if (closed) return reject(new Error("Query workers are closed"));
    queue.push({ id: ++nextId, name, args, resolve: resolve as Pending["resolve"], reject }); pump();
  })) as Read;
  return { read, close: async () => { closed = true; for (const job of queue.splice(0)) job.reject(new Error("Query workers are closed")); await Promise.all([...busy.keys()].map((w) => w.terminate())); } };
}
