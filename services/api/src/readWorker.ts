import { parentPort, workerData } from "node:worker_threads";
import { openDatabase } from "./db";
import { runRead, type ReadJob, type ReadReply } from "./reads";
import { makeStore } from "./store";

// M.7: one query worker. It owns a read-only connection; slow statements are logged here, like on the main thread.
const store = makeStore(openDatabase((workerData as { dbPath: string }).dbPath, (line) => console.warn(line), true), { readOnly: true });
parentPort!.on("message", ({ id, name, args }: ReadJob) => {
  let reply: ReadReply;
  try { reply = { id, value: runRead(store, name, args) }; }
  catch (e) { reply = { id, error: e instanceof Error ? e.message : String(e) }; }
  parentPort!.postMessage(reply);
});
