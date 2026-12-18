# PERF: how to re-check the speed budget

Budget (INSTRUCTIONS.md section 6): cold start < 2 s, tab switch < 100 ms, draft evaluation < 150 ms.

## Server (every route)
Every API answer carries `Server-Timing: handler;dur=<ms>` (the handler's own time, without the wait in the connection queue). Read it in DevTools (Network > a request > Timing) or:

    curl -s -D - -o /dev/null "https://apex-api.damferr.online/v1/players/<name>%23<tag>/champions" | grep -i server-timing

Handlers over 2 s are also logged as `SLOW handler ...` (`docker compose logs api`).

Routes to time after opening a profile (run each twice: cold, then warm): `/v1/players/:id` (summoner), `/matches?limit=20`, `/champions`, `/history`.
Also time one while the collector runs and one right after `docker compose restart api` (cold DB cache), because that is where a 3.7 GB database is slowest.

## Measured so far (U.3, Dec 18, synthetic, NOT the real server)
In-memory DB, 300 player games, 3,300 matches, 1 in 4 with a 15 min frame, warm, average of 20 runs:

| read | time |
| --- | --- |
| `playerGames` (all season rows) | 0.9 ms |
| `playerGoldDiffs` (the Gold @15 join) | 1.1 ms |
| `newestPlayerGame` | 0.01 ms |

So reading the stored rows is not the regression by itself (suspects c and d of PLAN.md U.3 are cheap per call). What these numbers cannot show, and the VPS timings must:
- the 2 read workers (`reads.ts`) are shared with the heavy stat scans, so a profile read can wait in their queue;
- cold page reads on the 3.7 GB file (`participants` is touched by the gold join);
- Riot waits: history sync and collector share the `low` lane (50 calls / 2 min on a personal key for both).

## Measured on the VPS (U.3, Dec 18, owner's `curl.exe`, handler ms)
| route | cold / after `docker compose restart api` | warm |
| --- | --- | --- |
| summoner `/v1/players/:id` | 77.4 / 2.5 | 0.2 |
| `/history` | 10.6 / 8.9 | 11.9 to 16.3 |
| `/champions` | 15.4 / 13.5 | 14.8 to 16.1 |
| `/matches?limit=20` | 147.5 / **31,928.5** | 33.2 / 1,181.0 |

Round trip Prague to the VPS adds about 100 ms. Reads are cheap; the one regression is `/matches` right after a restart (32 s, then 1.2 s).
Two causes fit and the first run could not tell them apart: (1) the 20 `match:<id>` rows of the response cache (`kv`, read on the MAIN thread) are cold on the 3.7 GB file, which would also freeze other requests; (2) those matches are not in `kv` any more (pruned after 7 days, or the cache is empty) and 20 Riot calls wait in the limiter behind the collector.

## `/matches` split (stored path only)
`Server-Timing: handler;dur=A, rows;dur=B, summaries;dur=C, riot;dur=D;desc="N fetched"`:
- `rows` = reading the stored season rows (worker thread). Big: read-worker queue or cold file.
- `summaries` = loading the 20 matches (cache table on the main thread + Riot). `riot` = the slowest single Riot fetch, `N` = how many matches came from Riot.
- `summaries` big and `N` = 0: the cache table read is slow (cause 1). `N` > 0 and `riot` big: Riot / limiter wait (cause 2).
Also check on the VPS: `docker compose logs api | grep -E "SLOW|LOOP"` (a `LOOP BLOCKED` line right after the restart means cause 1).

## U.3 finding (Dec 18, after the split above)
Owner's VPS run after a restart: `handler 430.8 / 5531.4 ms`, `rows 337.5 / 5493.4 ms`, `summaries 28.5 / 36.4 ms`, `riot 0 fetched`. So Riot and the cache table are NOT the cause: the stored-rows read (`playerGames` on a worker) waited in the queue behind `/v1/champions` (SLOW handler 6.6 s: two scans of 3.5 s and 2.1 s) while both workers were busy. Fix: `reads.ts` has a reserved light lane (`LIGHT_READS` = `playerGames`, `playerGoldDiffs`, 1 worker); the heavy reads keep their 2 workers. Re-check: run `/matches?limit=20` while `/v1/champions` runs; `rows` should stay near 0 to 50 ms.
The startup `LOOP BLOCKED 14 s` (migration `UPDATE matches SET platform`, timeline pick) is a main-thread block at boot only; not changed here.

## U.3 re-check after the light lane (Dec 18, VPS, after `docker compose restart api`)
`/matches?limit=20`: `handler 268.9, rows 173.5, summaries 36.4, riot 0 fetched` (before: `rows` 5,493 ms). The lane fix works; one sample, 173 ms is above the 0 to 50 ms hope (cold file).
Cold scans seen in `docker compose logs api` after the restart (NOT fixed): `/v1/radar-reference` 40.7 s (SQL 40.1 s), `/v1/patch-trends?role=*` 53.8 s, `/v1/draft/data` 62.4 s (SQL 52.1 s damage / role aggregate over `participants`), `bans` by patch 11.2 s; `LOOP BLOCKED` 11.6 s, 14.2 s, 3.1 s. Startup also has `DELETE FROM kv` 1.1 s and `tl_state IS NULL` picks of 1.0 to 1.5 s.

## U.3b1 (Dec 18): what to look for after the redeploy
Cause found in the code, not measured: the 40 to 62 s handlers are the boot warm-up (`server.ts` fired ~11 heavy requests at once; `radarTable`, patch totals and averages lived only in memory and were lost on every restart). Now: scans are also stored in `kv` (`scan:...`, same TTL), and the warm-up runs one request at a time.
Check: `docker compose restart api` TWICE, then `docker compose logs api | grep -E "SLOW|LOOP"`. After the second restart `/v1/radar-reference` and `/v1/patch-trends` must NOT show up as SLOW (their copy is in `kv`; the first restart after this deploy still scans once). `/v1/draft/data` and `/v1/champions` can still be slow (U.3b2).

## U.3b1 result on the VPS (Dec 18, owner's log after two restarts)
First boot after the deploy: `/v1/radar-reference` 48.2 s (fills the `kv` copy), `/v1/champions` 2.7 s, `DELETE FROM kv` 1.1 to 1.7 s. Second boot: only the `DELETE FROM kv` line. No `patch-trends`, `draft/data` or `LOOP BLOCKED` lines any more.
## U.3b2 (Dec 18): what to look for
Scan answers (`memoScan`: radar table, patch totals, averages) and `cachedScan` / `/v1/draft/data` answers are served expired for up to 6x their TTL (10 min -> 1 h, 6 h -> 36 h) while one background run refreshes them. So after the 6 h reference TTL the radar scan (still 48 s) runs in the background and nobody waits: a profile open or `/v1/draft/data` should never show a SLOW handler at a TTL boundary. Check after a few hours: `docker compose logs api | grep -E "SLOW handler"` shows no radar / draft / patch-trends handler. The SQL lines can still appear (background). Only the very first answer after a long idle (> 6x TTL) or after a data wipe waits.
