/**
 * M.5 diagnostics: names whatever freezes the server. Node runs the whole API (and the collector's database writes) on ONE thread, and the SQLite scans are synchronous,
 * so one slow query makes every other request, including /health, wait. Two kinds of log line (docker compose logs api):
 *   SLOW handler 53.2 s GET /v1/...   a request whose own handler ran this long (queued requests are NOT counted: only the handler time)
 *   LOOP BLOCKED 53.4 s               the server did nothing else for this long (the cause is the SLOW line just before, or the collector / a cleanup)
 */
export const SLOW_HANDLER_MS = 2000, LOOP_BLOCKED_MS = 3000;

/** Logs when the event loop was late by more than `warnMs` (a timer that should fire every `everyMs` fired much later). Returns the timer so it can be stopped. */
export function watchEventLoop(log: (line: string) => void, opts: { everyMs?: number; warnMs?: number; clock?: () => number } = {}): NodeJS.Timeout {
  const everyMs = opts.everyMs ?? 500, warnMs = opts.warnMs ?? LOOP_BLOCKED_MS, clock = opts.clock ?? (() => performance.now());
  let last = clock();
  const timer = setInterval(() => {
    const at = clock(), late = at - last - everyMs; last = at;
    if (late > warnMs) log(`LOOP BLOCKED ${(late / 1000).toFixed(1)} s (see the SLOW lines just before this one)`);
  }, everyMs);
  timer.unref();
  return timer;
}

/** The log line for a finished handler, or undefined when it was fast. Pure. */
export function slowHandlerLine(method: string, url: string, ms: number, limitMs = SLOW_HANDLER_MS): string | undefined {
  return ms > limitMs ? `SLOW handler ${(ms / 1000).toFixed(1)} s ${method} ${url.split("#")[0]!.slice(0, 200)}` : undefined;
}

/**
 * Times every SQL statement of a database connection and logs `SLOW SQL 14.0 s <statement>` for the ones slower than `limitMs`. The request log above only says which
 * request was running (and requests that wait on each other all look slow); this names the one query that actually held the thread. Call it before `makeStore(db)`.
 */
export function timeSql<T extends { prepare: (sql: string) => unknown; exec: (sql: string) => unknown }>(db: T, log: (line: string) => void, limitMs = 1000, clock: () => number = () => performance.now()): T {
  const say = (sql: string, ms: number) => { if (ms > limitMs) log(`SLOW SQL ${(ms / 1000).toFixed(1)} s ${sql.replace(/\s+/g, " ").trim().slice(0, 200)}`); };
  const prepare = db.prepare.bind(db), exec = db.exec.bind(db);
  db.prepare = ((sql: string) => {
    const st = prepare(sql) as Record<string, (...a: unknown[]) => unknown>;
    for (const m of ["all", "get", "run"]) { const orig = st[m]!.bind(st); st[m] = (...a: unknown[]) => { const t = clock(); try { return orig(...a); } finally { say(sql, clock() - t); } }; }
    return st;
  }) as T["prepare"];
  db.exec = ((sql: string) => { const t = clock(); try { return exec(sql); } finally { say(sql, clock() - t); } }) as T["exec"];
  return db;
}
