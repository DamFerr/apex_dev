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

Next: owner pastes the `Server-Timing` values (cold and warm) for the four routes; the fix follows the numbers.
