# STATUS

## Current State
- **Cleanup (Dec 1 2026), owner request:** README rewritten for the hosted backend (local backend = development only), `docs/STATUS_ARCHIVE.md` deleted (references removed from INSTRUCTIONS/PLAN), this file trimmed. No code changed. The owner removes the stale local `services/api/apex.db` and build folders on the PC (commands were given in chat).
- **Collector button (Dec 1 2026):** Pause/Resume took 10-15 s because `POST /v1/collector/stop` waited for every worker's in-flight Riot call (`halt()`). Now `Collector.stop()` answers at once (status paused, workers wind down in the background; a `start()` during the wind-down sets `restart`, no doubled workers), the route no longer waits, `collectorCommand` returns the new status, and Settings updates the button optimistically (cancel in-flight poll, `busy` blocks double clicks, rollback + toast on error). New `collectorStop.test.ts` (3). api 378/378, desktop 177/177, both tsc clean. NOT verified: on the real server (needs `docker compose up -d --build`), e2e not run.
- **LP history (Dec 1 2026):** Challenger/Grandmaster no longer shown as "Master+": `rankPointLabel` (cards, tooltips, Changes) and `ladderTickLabel` (chart axis; one apex tier on the chart = named, mixed = plain "N LP") in `packages/stats-core/src/ladder.ts`; `LpHistory.tsx` left margin follows the longest axis label. stats-core 92/92, desktop tsc clean. NOT verified: real layout of long labels (Grandmaster).
- **Server (S.1 to S.6 DONE):** hosted on Hetzner (Docker + Caddy, `docs/DEPLOY.md`), daily backup `scripts/backup-db.sh`, per-IP limit `CLIENT_RATE_PER_MIN` + `TRUST_PROXY`, single-flight caching and 7-day response-cache prune, `APEX_ADMIN_TOKEN` (collector start/stop via `X-Apex-Admin`), open mode (`APEX_OPEN=1`, no shared token in the app; a 401 means the server is still private). Client default address from `VITE_APEX_BACKEND_URL`; Settings > Data > Advanced holds address, Test connection and collector. Personal Riot key: do NOT make the server public with it; a production key is still needed for a real release. **Open mode is ON (owner confirmed, Dec 1 2026).**
- **Features built (real data):** Tauri 2 app, LCU connector, draft engine, champion page (patch history + game length panel, matchups, builds, item WPA), tier list, Leaderboard (`/leaderboard`, backend `/v1/ladder`), Live Game (no roles shown, only an estimated order), Recap, overlay v1, draft/rune import, Ctrl+K palette, profile sidebar, champion links everywhere (`ChampLink`), LP history, Master+ cut-offs by seat.
- Dropped: E.11 global overlay hotkey, exclusive-fullscreen overlay, pings, F.1, mock-LCU work (mock and its e2e stay untouched).
- Still NOT verified in the real app: pool chips, radar, live-roles endpoint, ban buttons in the real ban phase, Leaderboard layout and fill speed, Settings layout, E.10 allowlist (`lcu.rs`), overlay drag in game, `target=_blank` patch links (a `tauri-plugin-opener` needs the owner's OK). Not run: build, e2e, Rust, real game.
- Owner decisions: NO rank-tier groups (ranks stay cumulative, "Gold+"); NO duo detection. Do not propose either again.
- Rules kept: never `text-base` (use `text-[1rem]`); Flash left on the champion page; overlay shows no runes/spells; autoImport/clickActions ON by default, each action one click. Compliance: `docs/COMPLIANCE.md`. Older decisions: `git log -S"<keyword>"` and `PLAN.md`.
- Backlog: queue-agnostic filter (needs a design call), per-role synergies, game-end popup switch, `Draft.tsx` `poolZ` overall rate, store `visionScore`, per-role pool (`byRole`), comfort picks, longer-window pool endpoint.

## Next Step
Server is in open mode. Owner checks the app (Test connection, collector with the admin token) and the LP chart labels. If the owner reports a problem (403/429, Settings, labels, e2e), fix that first. Otherwise ask what to do next.

## Files to Read Next
1. Depends on the owner's choice; none needed to start. 2. Backup problem: `scripts/backup-db.sh`, `docs/DEPLOY.md` (Backups). 3. Open mode: `services/api/src/exposure.ts`, `docs/DEPLOY.md` (Public mode). 4. LP chart: `apps/desktop/src/app/LpHistory.tsx`.

## Do Not Touch
- Lockfiles, `node_modules`, `dist`, `target`, `apps/desktop/src-tauri/gen/`, `apps/desktop/src-tauri/icons/`, `test-results`, `playwright-report`, `*.db`.
- Existing `services/api/src/*.test.ts`, `packages/*` (except named by a step), Rust (`src-tauri/src`) unless a step names it or the owner pastes a compile error.
