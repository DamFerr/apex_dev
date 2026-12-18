# PROJECT APEX: MASTER PLAN

Converted from the "Project Apex" PDF and aligned with the repo (repo wins on any difference, see section 4).
**Do not read this whole file in a coding turn.** Read only the section of the current step ID (`grep -n "A.2c" PLAN.md`).

Status legend: ✅ done · ✅\* done but not verified on a real League client / e2e / real data · ◐ partial · ⬜ not started · ? not mentioned in the handoff, check the code before planning.

---

## 1. Vision and principles
1. One app, zero tab switching: before, during and after a game, in one window plus an optional overlay.
2. Statistical honesty: sample sizes, intervals, Bayesian-adjusted win rates everywhere.
3. Depth on demand: simple defaults, every filter and raw number for analysts.
4. Fast: draft recommendations under 150 ms locally.
5. Respect the rules: no hidden information, no gameplay automation.

Where Apex should beat Blitz / DPM.lol / Lolalytics / U.GG / DraftGap / iTero: one unified model (draft win probability that also knows your champion pool), personalized recommendations, an account analysis that explains why you are stuck, one consistent data pipeline behind every screen.

## 2. Scope decisions
- Platform: Windows first (League client and Vanguard), macOS second, no Linux.
- Data: only the official Riot API (Match-v5 + timeline, Summoner, League, Spectator-v5, Champion-Mastery, Account-v1) plus Data Dragon / Community Dragon. No scraping of competitor sites.
- Personal project vs commercial product: **undecided** (affects Riot monetization rules, see section 11).

## 3. Repo layout (actual)
| Path | Purpose |
|---|---|
| `apps/desktop/src/app` | Screens: Home, Profile, Champions, ChampionPage, TierList, LiveGame, Recap, Draft, Settings, Overlay, Shell |
| `apps/desktop/src/components` | Design system and shared components (MatchRow, FilterBar, StatRows, icons, Tabs, Toaster, ui) |
| `apps/desktop/src/lib` | API client (`lib/api`), store, LCU/overlay/importer glue, hotkeys, formatters |
| `apps/desktop/src-tauri/src` | Rust: `lcu.rs`, `overlay.rs`, `lib.rs` |
| `apps/desktop/e2e` | Playwright specs |
| `services/api/src` | Fastify + Node SQLite backend: Riot client, rate limiter, collector, build/stat computation, endpoints |
| `packages/schema` | Shared types and queue definitions |
| `packages/stats-core` | Wilson, Bayesian shrinkage, ladder, patch delta, win-rate band, WPA, timeAgo |
| `packages/lcu-core` | Champ select state machine, runes/spells/items import logic, overlay position logic, `pageBuild` |
| `packages/lcu-mock` | Mock LCU server (bans, swaps, trades, dodges) |
| `packages/draft-engine` | Draft layers A+B, comp analysis, personal layer |
| `docs/COMPLIANCE.md` | Riot policy rules as applied in this repo |

## 4. Where the repo differs from the original PDF
- Backend is a **local Fastify + Node SQLite service** (`services/api`), not the PDF's Rust/Go + ClickHouse + Postgres + Redis cloud stack. Aggregates are computed from stored games in SQLite; only the 5 newest patches are kept.
- No mock data source: every screen reads the real local backend (no demo data).
- Collector reads **Ranked Solo/Duo (420) only**, all regions x ranks, timelines for a share of games (`COLLECT_TIMELINES`), with timeline backfill.
- No ONNX inference, no sqlx, no gRPC; layers C and D of the draft model are not built (see E-steps and P3).
- Shared package names: `@apex/schema`, `@apex/stats-core`, `@apex/lcu-core`, `@apex/lcu-mock`, `@apex/draft-engine`, `@apex/api`. No `game-data`, `config` or `ml` packages yet.
- Rust has never been compiled or run in the build environment (owner tests on his machine).

## 5. The win-rate engine (condensed)
**Dimensions (filters):** patch, region, rank bracket (cumulative: "Emerald+" = Emerald IV and up), queue, role, champion / opponent / teammate, game length, side, first-blood / first-objective, items / runes / spells / skill order, mastery, time of day (personal only).
**Metrics:** outcome (win/pick/ban rate, presence, games); statistical (Wilson interval, shrunk win rate, z-score, delta vs role average); laning (gold/CS/XP diff at 5/10/15/20); combat (KDA, KP, DPM, damage share, CC); economy; objectives; vision; duo/synergy (delta over expected); matchup; meta (tier score, trend, patch delta).
**Methodology:**
1. Bayesian shrinkage of small samples toward a prior (repo: prior 50, toward 50%).
2. Wilson intervals as hover detail; "low data" badge under threshold (repo: under 50 games).
3. Confounder control: raw and adjusted matchup/synergy (PDF: logistic regression; repo: additive log-odds expected values).
4. Patch weighting with exponential decay (repo: 5-patch window instead).
5. Skill-conditioned win rates for "expert" champions (⬜).

**Draft win-probability model (layers):** A baseline (champion-in-role + matchup + synergy, summed in log-odds) ✅. B comp features (damage balance, engage/peel/poke, scaling, waveclear, CC, tankiness) ◐ (damage balance, frontline, CC measured; engage/peel/poke/scaling/waveclear need a real source, do not guess from class tags). C ML model (gradient-boosted trees or small NN on 10-champion drafts, ONNX local) ⬜ P3. D personalization (own win rate, mastery, recent form, shrunk to population) ◐ (`personal.ts` exists, check scope). Output: win probability with confidence band plus top-3 explanations.
**AI coaching layer (P4):** language model turns a verified stats payload into advice; never invents numbers; links to evidence.

## 6. Feature catalogue and status
### 6.1 Draft assistant
| Feature | Phase | Status |
|---|---|---|
| Champ select detection via LCU (picks, bans, roles, swaps, trades) | P1 | ✅\* |
| Auto-import runes, item sets, summoner spells on lock (mirrors champion page) | P1 | ✅\* |
| Auto-accept, auto-pick/ban hover (optional, OFF by default) | P1 | ? |
| Pick recommendations ranked by win probability for your role | P2 | ◐ engine A+B; check UI |
| Ban recommendations (personal, meta, lane-opponent pool) | P2 | ? |
| Live win-probability bar | P2 | ? |
| Team comp analyzer | P2 | ◐ |
| Synergy / counter heatmaps | P2 | ◐ tables on champion page, no heatmap |
| Personal pool overlay on suggestions | P2 | ? |
| Role-swap/trade suggestions, offline draft simulator, predicted enemy picks | P3 | ⬜ |
| Pro draft mode (Fearless, Bo3/Bo5) | P4 | ⬜ |

### 6.2 Champion pages and builds
| Feature | Phase | Status |
|---|---|---|
| Win/pick/ban rate (stat strip with tier, change vs previous patch) | P1 | ✅ |
| Builds: starting items, boots, build order, core, situational, support item | P2 | ✅ |
| Build types: every game named from starter, boots and core 3 by a weighted trait score, rolled up per name, situational items per build | P2 | ✅ (rebuilt Nov 2026, see STATUS) |
| Runes (full trees, page-level win rate, shards) | P2 | ✅ |
| Skill order, summoner spells | P2 | ✅ (skill order needs 10+ timeline games) |
| Matchup table, synergy table (expected vs actual, shrunk, Wilson) | P2 | ✅ |
| Lane diffs: gold/CS/XP at 10/15/20, solo kills, first blood | P2 | ◐ matchup WR only; diffs ? |
| Patch change tracking | P2 | ✅ (auto-linked patch notes ?) |
| Win rate by game length / first-item time / lane lead | P3 | ◐ WPA strata only |
| Counter-pick difficulty, power-spike timelines | P3 | ⬜ (power-spike alerts excluded by compliance) |
| Pro builds, OTP builds | P4 | ⬜ (left out until a real data source exists) |
| Curated tips | P5 | ⬜ |

### 6.3 Tier lists and meta
| Feature | Phase | Status |
|---|---|---|
| Tier list per role/rank/region/patch (Ranked Solo) | P2 | ✅ (other queues ⬜) |
| Custom score formula with user weights | P3 | ⬜ |
| Meta trackers (rising/falling, hidden gems) | P3 | ◐ Patch changes tab |
| ARAM / Arena / rotating-mode stats | P3 | ⬜ (collector reads 420 only) |
| Item and rune stats pages | P3 | ⬜ |
| Leaderboards | P4 | ⬜ |

### 6.4 Summoner profile and match history
| Feature | Phase | Status |
|---|---|---|
| Riot ID search, recent searches, favourites | P1 | ✅ |
| Rank, LP history, peak/season history | P1 | ◐ LP history only from Apex lookups; no peak/season |
| Match history, infinite scroll, queue filter | P1 | ✅ |
| Match history filters champion / role / patch / date | P1 | ⬜ optional |
| Match detail (scoreboard, builds, runes, KDA, damage, vision) | P1 | ✅ |
| Mastery view | P1 | ✅ |
| Per-player champion stats | P1 | ? |
| Timeline view (gold/XP graphs, kill map, events) | P2 | ? |
| Role/queue distribution, tilt, compare players, duo detection | P3 | ⬜ |
| Smurf estimate (labelled), profile sharing, OBS widget | P4 | ⬜ |

### 6.5 Live game scouting
| Feature | Phase | Status |
|---|---|---|
| Live game lookup via Spectator-v5, 10 players with rank and form | P2 | ✅\* |
| Team strength, lane predictions, premade hints | P3 | ⬜ |
Never show information the game itself hides.

### 6.6 Account analysis (differentiator)
| Feature | Phase | Status |
|---|---|---|
| Performance score per game/champion (normalized by role, rank, patch) | P2 | ✅ per game vs rank and own average (E.7/E.8); per champion not done |
| Skill radar, strengths/weaknesses report with evidence, champion pool analysis, rank-up roadmap, improvement tracker, vision heatmaps, build review | P3 | ⬜ |
| Replay key moments, AI coaching summary | P4 | ⬜ |

### 6.7 In-game overlay (Windows)
| Feature | Phase | Status |
|---|---|---|
| Overlay v1: static pre-game build card, 4 corners, click-through, OFF by default | P2 | ◐ (Rust never run here) |
| Movable overlay, position per monitor | P2 | ⬜ (steps D.*) |
| Click-tracked cooldown timers, objective timers, gold/item indicators (Live Client Data API), personal goals, layout/hotkeys | P3-P4 | ⬜ blocked until compliance re-check (no Live Client Data now) |

### 6.8 Post-game
| Feature | Phase | Status |
|---|---|---|
| Automatic recap (score, ranking vs lobby, LP change, key stats) | P2 | ✅ |
| Performance grade vs your average and vs rank average | P2 | ? |
| Highlight timeline, mistakes list, build vs winning baseline | P3 | ⬜ |
| One-click share | P4 | ⬜ |

### 6.9 Esports and pro play (all P4 ⬜)
Pro accounts, pro builds/runes, pro draft database, Fearless support.

### 6.10 Social and utility
| Feature | Phase | Status |
|---|---|---|
| Themes (dark, light, colorblind), accessibility | P2 | ✅ |
| Friends list via LCU, notifications, patch notes reader with impact score, local player notes | P3 | ⬜ |
| Localization (EN first), settings sync / cloud backup | P4 | ? / ⬜ |
| Duo finder (opt-in), plugin/API system | P5 | ⬜ |

## 7. Roadmap and phase gates
| Phase | Scope | Exit criteria | Status |
|---|---|---|---|
| P0 Foundation | Audit, legal review, API key, stack, design system, scaffold, CI | Approved architecture, key submitted | done (scaffold, CI, design system exist) |
| P1 Core Desktop MVP | Tauri shell, LCU connector, auto-import, Riot ID search, rank, history, mastery, champion page | User can search, browse matches, get runes auto-imported | ✅ complete |
| P2 Data Engine + Draft v1 | Ingestion, aggregates, champion/matchup/synergy, tier lists, live game, draft recs (A+B), recap, overlay v1 | Stats match third-party within tolerance; draft assistant usable in real games | mostly done, remainder in section 8 |
| P3 Analysis and Intelligence | Performance score, radar, insights, pool analysis, ML draft (C+D), advanced filters, ARAM/Arena, duo detection, notifications | Account reports, personalized draft recs | ⬜ |
| P4 Pro, Social, Scale | Pro data, leaderboards, sharing, localization, AI coaching, sync, smurf score | Public beta | ⬜ |
| P5 Ecosystem | Plugins/API, duo board, mobile, web app | 1.0 | ⬜ |
Rule: P1 ships before P2 starts; do not start a phase before its predecessor's exit criteria are met, but design modules so later phases plug in.

## 8. STEP BACKLOG (single-purpose steps, in execution order)
Rules: one step per turn; max ~4 source files plus tests; if a step grows, split it here first. `[ ]` = open, `[x]` = done. Owner-only steps are marked (owner).

### Done (one line each)
- [x] P1 complete (shell, LCU connector + mock, import, search, profile, mastery, champion basics, settings).
- [x] A.1 Champion stat strip. [x] A.2a Build panel: big coloured numbers. [x] A.2b Tables: big coloured win rates.
- [x] B Match history: shared `MatchRow`, queue filter (backend `?queue=`).
- [x] F Draft import mirrors the champion page (`lcu-core/pageBuild.ts`).
- [x] Fix: `text-base` painted text near-black (see STATUS). [x] Build fixes: boots rule, support item slot, ADC role-bound boots (`roleBoundItem`), boots options share.

### A. Finish the champion page
- [x] **A.2c Copy read-through.** Copy only, no logic: shorten the remaining long sentences on the champion page: `PatchPanel.tsx` (the long caption under the table, the "could not be loaded" and "No collected games..." lines), `BuildPanel.tsx` ("Keystones only · full pages need newer games" and its tooltip), `RelationsPanel.tsx` ("Not enough games yet: a pairing needs 5+ games..."). Move detail into tooltips with `sr-only` text. Keep the e2e text match `/Not enough games yet/` in `e2e/champions.spec.ts` line ~115 working (keep the phrase or update the spec). Done when: typecheck passes, no sentence longer than ~8 words stays visible, tooltips carry the detail.
- [x] **A.3 (owner) Visual check** of the champion page at 1100, 1400 and 1920 px: owner confirmed it works as intended (Nov 2026).

### H. Hygiene and owner decisions (run in parallel, none blocks the next step)
- [x] **H.1 (owner)** Full e2e run, Profile and Home at 1100 px: owner confirmed ok (Nov 2026). C e2e (`champions palette profile backend`) also ok.
- [x] **H.2 (owner)** Real ADC game checked: matches carry extra item fields (`roleBoundItem` 1200), stored as items, so the boots icon is fine; owner confirmed (Nov 2026).
- [x] **H.3 (owner decision, Riot policy)** Decided: allow-list. Chips: All, Ranked Solo/Duo, Ranked Flex, Normal Draft, ARAM, Arena. No Blind, no Other, no ARAM Mayhem chip (2400 is private in Match-v5, so unusable). "All" shows only these groups, so Brawl, League Classic, Swiftplay, Quickplay and rotating modes are hidden. Done as H.3a below.
- [x] **H.3a** `packages/schema/src/queues.ts`: Blind and Other removed, `queueGroupOf` returns null outside the groups, `matchesQueueFilter("all", id)` is the allow-list; backend `app.ts` hides non-named queues in "All"; stale stored `blind`/`other` falls back to All in Home and Profile; `queues.test.ts`, `app.test.ts`, `profile.spec.ts` updated (api 285, desktop 39 pass; e2e not run here). If Riot ever exposes Mayhem under a usable id, add it as a one-line group.

### B. Match history leftovers (optional, cheap)
- [x] **B.1** Backend: optional `champion` and `role` params on `GET /v1/players/:riotId/matches` (applied after loading, like Arena/Other). Files: `services/api/src/app.ts`, test.
- [x] **B.2a** UI: role chips + champion picker on Profile (`MatchFilterChips` in `MatchRow.tsx`, `matchFilter` in `lib/store.ts`, `MatchFilter` + optional param on `getMatchPage`/`getRecentMatches` in `@apex/schema`, `lib/api/http.ts`, e2e). Note: repo differs from plan: `FilterBar.tsx` is region/patch/rank only, so chips live in `MatchRow.tsx`.
- [x] **B.2b** UI: same chips on Home. Files: `lib/api/index.ts` (`useMatches` takes a `MatchFilter`, in the query key), `app/Home.tsx`, e2e. Champion options on Home: your pool (`usePool(me)`).

### C. One search bar (A.2c is done, unblocked)
- [x] **C.1** Pure matching function (case, space and apostrophe-insensitive: "kaisa", "wukong") with unit tests. Files: new `apps/desktop/src/lib/searchMatch.ts` + test.
- [x] **C.2** Recent searches and favourites store: confirm what `lib/store.ts` already holds; add only what is missing, with tests.
- [x] **C.3** Ctrl+K palette: group "Champions" (icon) using C.1. Files: palette component, `lib/nav.ts`.
- [x] **C.4a** Palette group "Players": favourites + recents (star toggle, Shift+Enter) and a "Look up name#tag" row for a full Riot ID; no Riot calls while typing.
- [x] **C.4b** Backend: `GET /v1/players?q=&limit=` lists players this backend already looked up (read from the local `acct:` cache rows via new `Cache.scan`; no Riot call, q needs 2+ characters). Note: there is no players table; names only exist for Riot IDs looked up through the backend (participants store puuids only).
- [x] **C.4c** Client: `useStoredPlayers` (`lib/api`, debounced 200 ms, 2+ characters, never throws) feeds the palette Players group via `buildPaletteEntries` option `stored`; deduped against favourites/recents.
- [x] **C.5** Palette keyboard and e2e: new `apps/desktop/e2e/palette.spec.ts` (6 tests: arrows/Enter/Esc, champion `LEE sin`, Riot ID lookup + recents, Shift+Enter favourite + reload, stored player, backend offline). Written and parsed but NOT run (no browser in the build environment): owner runs `pnpm --filter desktop test:e2e palette`.
- [x] **C.6a** Removed `SearchBox` (Home 2x, Profile 2x; component deleted). Copy now points to Ctrl+K; Profile keeps its recent-search chips. e2e: `profile.spec.ts` (first test now uses the palette) and `backend.spec.ts` (NA Riot ID lookup via the palette). Decision: LiveGame's "Riot ID to scout" form stays (it scouts a live game at `/live/<id>`, which the palette cannot do) and its spec is untouched.
- [x] **C.6b** Removed the Champions page "Filter champions" field (table keeps role chips and sorting; sorting now copies the list so cached data is not reordered). e2e: `champions.spec.ts` asserts the field is gone and adds a palette test (`lee` opens LeeSin). Block C complete.

### G. Draft rework (owner request Nov 2026, split into single-purpose steps; G.1 first, then in this order)
- [x] **G.1** Import rules: item sets = all builds of the champion and nothing else Apex (older Apex sets deleted, foreign sets untouched); exactly one "Apex: " rune page (overwritten, extras deleted); client writes queued. Files: `lcu-core/src/items.ts`, `runes.ts`, `lib/importer.ts` + tests.
- [x] **G.2** Draft engine math: readable, documented layers (win rate, matchup, synergy, comp balance), shrinkage and confidence in one place, tests. Files: `packages/draft-engine/src/*`.
- [x] **G.3** Clickable draft: click a champion to lock it in / ban it for any slot of the session (client-side what-if state), with undo. Files: `app/Draft.tsx`, `components/ChampionPicker.tsx`, `lib/whatIf.ts`. Backlog: what-if without a running champ select (sandbox with 10 empty slots), Ctrl+Z. REMOVED by the owner (Nov 2026): the what-if layer is gone; replaced by opt-in Hover buttons on suggestions.
- [x] **G.4** Draft data: show each recommendation's build (items, runes, summoner spells) from the same build data as the champion page. Files: `app/Draft*.tsx`, `lib/importer.ts` (read only).
- [x] **G.5** Draft layout rework and cleanup: remove the import log and everything that does not look like a user app; consistent cards, spacing, numbers over text. Files: `app/Draft.tsx` + components, `lib/lcu.ts` (log removal).

### H. Draft: role correctness and pool weighting (owner request Nov 2026: no suggestions for other roles, mastery over recent games; reference: DraftGap)
- [x] **H.1** Pool: champions you only play in another role are left out of ban and pick suggestions (`poolForRole`); your record counts only for games in the role; mastery weighs 0.75 and recent games 0.25 (`familiarity`, `poolZ`, constants in `model.ts`); pool API returns `byRole` and your top 30 mastery champions. Files: `schema`, `services/api/src/app.ts`, `draft-engine/src/{model,personal}.ts`, `app/Draft.tsx` + tests.
- [x] **H.2** Role-keyed draft statistics (DraftGap-style): `store.draftStats` returns lane matchups and champion win rates per ROLE (today pairs are keyed by champion only, so top-lane games of a pair can feed a jungle suggestion); `DraftData.strength/matchup(…, role)`; `createRealData` keys by role with the old role-less lookup as fallback for old data. Files: `services/api/src/store.ts`, `packages/schema`, `draft-engine/src/{engine,real}.ts` + tests; may split again. Done: `draftStats` also returns `roleChampions` + `roleMatchups`; `DraftData.strength/matchup` take an optional role (role strength shrunk toward the champion's overall rate; a pair never seen in the role = 0, no leak); old backends fall back to the role-less numbers. Synergies stay role-less (backlog: per-role pairs).

### I. Pick setup page (owner request Nov 19 2026): Draft opens by itself, a setup page on lock-in, import runes + spells + build
Compliance (`docs/COMPLIANCE.md` row 3): writes only your rune page, spells and item sets, auto-import stays OFF by default, no input injection.
- [x] **I.1** Draft page opens when champ select starts (`autoOpenDraft`, on by default, Settings toggle, fires once per draft). Files: `lib/nav.ts` (`shouldOpenDraft`), `store.ts`, `Shell.tsx`, `Settings.tsx`, tests.
- [x] **I.2** Pure selection model `lib/pickSetup.ts` (`PickSetup {variantId?, runePage?, spellPair?}`, `resolveSetup`: defaults gated by `MIN_BUILD_GAMES`, an explicit choice is always honoured, bad indexes fall back); `importRunes`, `importSpells` and `runImport` take an optional `PickSetup`. Item sets still write every build type (all variants), not only the chosen one: I.3 decides if that should change.
- [x] **I.3a** Setup page `/draft/setup/:id/:role?` (`app/PickSetup.tsx`, id = Data Dragon id): build-type, rune-page and spell-pair pickers using `resolveSetup`, Import button (`runImport(key, role, sel)`, desktop + connected only). `DraftBuild.tsx` now exports `Wr` and `RuneIcons`. Item sets still write every build type. Not linked from anywhere yet.
- [x] **I.3b** Setup page opens on lock-in: pure `setupPathOnLock` (`lib/nav.ts`), effect in `Shell.tsx`; only from the Draft page itself (never moves you off another screen), once per lock-in, not in the compact window; own setting `autoOpenSetup` (on by default, Settings toggle). e2e `draft.spec.ts`: lock-in opens the page, back to Draft stays; the other draft tests switch the setting off. Repo vs plan: no spell-pair pick in the e2e (build data of the test backend not confirmed); Import is desktop-only so not in e2e.
- [x] **I.4** Import state on the setup page: `useDraft.imported` (champion key an import last wrote; set by `runImport` when a step wrote something (`wroteAnything`), cleared when a new draft starts); the page shows an "Imported" badge and the button reads "Import again"; a changed pick is only written on the next click. Auto-import on lock-in already imported the defaults (unchanged, still OFF by default). e2e only checks that the browser never claims an import (it cannot write): a real "Imported" e2e needs F.1.
- [x] **I.5** (owner request Nov 20 2026) Setup page = the champion-page build (`BuildPanel` with `pick`: full rune pages, spells, items, skill order; build type, rune page and spell pair are clickable and lit = written), every click auto-imports during champ select (I.6: at once, only what changed) (button stays as "Import again"); when the game starts the setup page gives way to `/draft`, whose tab follows the client to "Live game" (`liveTabOnGameStart`). `docs/COMPLIANCE.md` row 3 updated. e2e: game start opens the live tab. Not tested: the auto-import itself (Tauri only, needs F.1).
- [x] **I.6** (owner: clicking felt slow) Click imports are immediate (no 500 ms pause), write only what changed (`changedSteps`: rune click = runes, spell click = spells, build type = both), reuse the build already on screen (no re-fetch), skip the item sets after the first import (they do not depend on the choice), and have no success toast (the "Imported" badge shows it). Fast clicks merge into one follow-up write with the latest choice. `runImport(key, role, sel, { build, only, quiet })`. Needs a check in the real desktop app.
- [x] **I.7** (owner request Nov 20 2026) The setup (build) page keeps the draft context: next to or above the build chooser it still shows almost everything of the Champ select page except the picking: both teams with their picked and banned champions, the win-probability bar (with its games count), team composition, and the win rates of the champions and matchups (the same data and components as the Draft page). NOT shown on it: ban and pick suggestions, pool checkbox, import toggles, click-suggestion buttons. Reuse, do not copy: pull the shared parts out of `Draft.tsx` into components both pages use (read `Draft.tsx` first and list which panels exist). Layout: build chooser stays the main column, draft context beside it on wide windows, below on narrow ones. Split it (e.g. I.7a extract shared panels, I.7b place them on the setup page). Desktop app only, no mock work.

### J. Draft model quality and usability (owner request Dec 6 2026; review of the engine against DraftGap, in this order)
- [x] **J.1** DONE Dec 6 2026, works in the real app (owner): pick suggestions rank every champion of the role (limit 100) and show the top 10 with "Show all N"; "Only champions I can pick" toggle (default on) limits candidates to `GET /lol-champ-select/v1/pickable-champion-ids` (allowlisted read in `lcu.rs`, `lib/pickable.ts`, tests). Unknown list (browser, not answered) = everyone shown.
- [x] **J.2** DONE Dec 6 2026: "Ignore champion win rates" switch (persisted `ignoreStrength` in the UI store, toggle on the Draft page): `evaluate`/`recommend` take `{ ignoreStrength }` and leave out layer A1 only. Design change vs the first plan (repo wins): the pair terms are ALREADY residual edges (net of strength), so with the strength term off nothing of a champion's general strength is left; a raw pair win rate would count strength again (a champion sits in 4 synergy pairs) and was not built. The win bar and the setup page follow the same switch and say "context only, 50% = even". NOT verified in the real app. If it does not feel like DraftGap's option, a raw-rate variant is the alternative.
- [x] **J.3** DONE Dec 6 2026: `packages/draft-engine/src/backtest.ts` (pure, 13 tests: clean games, stats like `store.draftStats`, the engine's own terms, ridge logistic fit, log loss, AUC, calibration, paired difference vs the strength-only baseline, report) and `scripts/backtest-draft.mjs` (read-only, run by the owner on a COPY of the database; usage in its header). Time split: oldest 60% builds the statistics, next 20% fits the weights, newest 20% is reported. Tested only on a synthetic league (it correctly finds noise terms there); NOT run on real data. Composition, scaling and mastery are not covered (they need profiles, length buckets, pool data).
- [x] **J.4** DONE Dec 6 2026: from the J.3 report on 149,842 real games (fitted strength 0.676, matchup 0.172, synergy 0.043; the weights-1 engine and the owner's wish were both worse than strength alone): `TERM_WEIGHTS` 0.68 / 0.17 / 0.04 in `model.ts`, applied in `evaluate` (`weights` option, `UNIT_WEIGHTS` = raw); pool bonus halved (`POOL_SCALE` 0.5, hand-set); backtest row "Engine as shipped". Composition, scaling and mastery are still NOT backtested. Bot-lane 2v2 term not built.
- [x] **J.5a** DONE Dec 6 2026: `runPriorSweep` + `scripts/backtest-draft.mjs --sweep` (pair prior x min games, refit weights, test log loss); `createRealData` option `pairPrior`. Waiting for the owner's run.
- [x] **J.5b** DONE Dec 6 2026: the owner's sweep on 149,842 games: all ten settings within 0.0002 test log loss (under 1 se), so `PAIR_PRIOR` 30 / `min` 3 stay and `TERM_WEIGHTS` are unchanged. Added the row "Fitted: strength only" and the paired "Pair terms on top of a correctly scaled strength" line to the report; owner to run it.
- [x] **J.5c** DONE Dec 6 2026: composition and scaling are backtested (profiles and length buckets from the train games only, the engine's own `compTerms` / `scalingTerms`, paired gain vs fitted strength only, and the hand-set penalties vs the shipped engine). Tested on synthetic data only; owner to run on real data.
- [x] **J.5d** DONE Dec 6 2026: from the owner's real J.5c run: damage balance (fitted 0.89) and crowd control (1.00) stay at their hand-set size, frontline too rarely active to judge, scaling fitted -0.15 (wrong sign) so `TERM_WEIGHTS.scaling = 0` (still shown, no longer counted). DEFERRED, do not build now: bot-lane 2v2 term and all-five-enemies matchups (the pair terms are noise, J.5); re-run `backtest-draft.mjs` when the database has 2-3x the games.

### K. Build block rewrite from scratch (owner request Dec 9 2026; NEXT; champion page AND Draft pick setup page use ONE component). The owner says "start" before K.1.
Context: the Dec 8-9 build work was reverted (tree = `c8ba331`), so the repo still has the OLD `BuildPanel.tsx` and `build.ts` / `buildKinds.ts`. The app talks to the VPS backend (`https://apex-api.damferr.online`), never a local one: every backend change needs a redeploy (`docs/DEPLOY.md`) before the owner can see it, and each step reply gives the deploy commands.
**Layout (blitz.gg style, clean, smaller icons):** left = build types, middle = runes (as now: keystone tabs with win rate/games, full trees, shards), right = items, full height. Bottom of left+middle: summoner spells (left) and ability order (right, as now incl. "levels 1-9 real" note). Build types sort: **Common (default)** or **Win rate** (no "Best" tab). The old "Items" and "Runes" blocks under the build block are REMOVED (find them in `ChampionPage.tsx` by grep; drop API fields only they used).
**Right column, top to bottom:** (1) Starter items, edge cases included (support item, jungle pet, lane starters, potions/wards): the most common EXACT start set of the build's timeline games. (2) Build order of the first three items + boots + support quest item, written as the real purchase steps: each item preceded by its DIRECT components only (Data Dragon `from`, one level: Lich Bane = Sheen, Aether Wisp, Blasting Wand; never the Amplifying Tome inside Sheen), in the order players really buy them. Example: Tear, Sheen, Phage, Hearthbound Axe, Trinity Force, Boots, Ionian Boots, Caulfield's Warhammer, Long Sword, Manamune, Caulfield's Warhammer, Pickaxe, Long Sword, Endless Hunger. Boots slot includes the mid-lane quest tier 3 boots. (3) The remaining legendary items: NO build path, just the most played items in that build, as many as the build's games usually fill (ADC 6 slots, support 4: median number of kept items per game minus what the order already shows). (4) Boots options (the main boots are already in the order). (5) Situational: every other legendary item the build's games kept. Each item shows win rate, WPA and games (existing shrinkage and "low data" under 50 games).
**Algorithm rules (simplest and real; the data is never invented or averaged into combinations that nobody plays):**
- Everything is derived from Data Dragon item fields, NO hand-kept item name lists (new items appear every patch). Rules found on the real list (K.0, Data Dragon 16.24.1) and built in K.1 (`itemRules.ts`): **upgrade form** = built from exactly ONE finished item (a legendary-priced assembled item, or tier 2 boots): Muramana -> Manamune, Seraph's -> Archangel's Staff, Fimbulwinter -> Winter's Approach, Diadem of Songs -> Whispering Circlet, every tier 3 boots -> its tier 2 boots (Swiftmarch, Crimson Lucidity ...); upgrade forms are NOT purchasable, so rules never filter by `purchasable`, and they are shown and counted as the BASE form. Forms are counted by NAME (the real list has two Diadem of Songs ids: copies are one form). Real-list check Dec 9: Trinity Force, Lich Bane, Manamune, Endless Hunger components match the owner's examples; 5 quest items, 9 boots folds found; Muramana / Seraph's / Fimbulwinter were NOT among the Rift-flagged items, so K.1b runs the rules on ALL items like the backend loader. **Quest item** = one of SEVERAL free forms (`gold.base` 0) of one unfinished base: the five support quest items (all from Bounty of Worlds), a choice shown as it is. **Legendary** = assembled (`from`), not boots / consumable / trinket / form / quest item, `total >= 1400` (`LEGENDARY_MIN_GOLD`: Mejai's Soulstealer 1500 is the cheapest finished item, Guardian's 950 the dearest non-finished), at the top of its recipe tree (what it builds into is only its own upgrade form: Whispering Circlet is legendary). **Boots** = tagged Boots or built from boots, with a `from` (tier 2 and up). **Direct components** = `from`, one level, WITH counts (Overlord's Bloodmail = 2 Tunnelers), none for consumables, none for a free upgrade or quest item (nothing is bought). **Starter items need no rule**: they are the purchases of the first 90 s as they are (potions, wards, World Atlas, pets). Duplicate names on the Rift list (Arena or old ids) are harmless: only ids that appear in real games matter.
- ORDER only from games WITH a timeline (games without one only know inventory SLOT order, which is not purchase order: this polluted builds before). Items, win rates and games of the rest list, boots options and situational come from ALL games (final inventory). The page shows how many games the order is based on; the owner may raise `COLLECT_TIMELINES` on the VPS.
- Build types: keep the existing naming (trait score, `classifySignature`), but a signature uses the item-rule outputs above (base forms, ordered first three from timeline games only).
- Order of a build = the MOST COMMON ordered tuple (first three legendary items, boots position, support item) among the build's timeline games (a mode, not an average). Steps between them = the direct components of those items, placed by the MEDIAN purchase position over those games, a component never after what it builds into; components always shown even when no game bought them as such.
- Boots slot exists when the build's most common boots are kept in at least 50% of its games (else boots are only an option); support quest item slot with the same 50% rule; its place is where the timeline shows it.
- Games, wins and win rate of a build stay the games of its group (owner decision: win rates are fine).
**Steps (each at most ~4 source files plus tests):**
- [x] **K.0** DONE Dec 9 2026 (owner ran it, report above rules) `scripts/check-items.mjs`: prints from the live Data Dragon item list what the generic rules find (legendary count, transform pairs, support quest items, tier 3 / quest boots, starters, consumables) so the rules are checked on real data before use. Owner runs `node scripts/check-items.mjs > items-report.txt` and pastes it. Offline-tested on a synthetic item list only; it found that transform forms (Muramana) are NOT purchasable, so rules must not filter them out by `purchasable`.
- [x] **K.1** DONE Dec 9 2026 (api 399/399; owner to run `node --experimental-strip-types scripts/check-items.mjs --rules` on the live list to confirm, see STATUS). Item rules, pure + tests (`services/api/src/itemRules.ts`, `ddragon.ts` fields as needed): legendary, base form (transforms), boots tiers incl. quest boots, support quest chain, starter / consumable / trinket, `directComponents`.
- [x] **K.1c** DONE Dec 9 2026 (api 417/417; owner re-runs `--rules` to confirm) Real Data Dragon 16.24.1 gives transform items (Muramana, Seraph's Embrace, Fimbulwinter, Diadem of Songs) NO `from` / `into`: they are orphans (not purchasable, same `gold.total` as their base), folded by shape in `itemRules.ts` (same total, best tag overlap >= 2, unique name, `into` link first, nearest id).
- [x] **K.2a** DONE Dec 9 2026 (api 414/414; not wired yet, K.3) Build engine part 1 (`services/api/src/buildBlock.ts` + tests): per build type: starter set (edge cases), ordered first three + boots + support (mode), purchase steps with direct components (median place), games/wins.
- [x] **K.2b** DONE Dec 9 2026 (api 433/433; not wired yet, K.3) Build engine part 2: rest items (slot count), boots options, situational, item WPA reuse; Common / Win rate ordering data; spells pairs, skill order and runes reuse the existing functions.
- [x] **K.3** DONE Dec 9 2026 (api 437/437; owner deploys, then checks `/v1/champions/<id>/build` has `blocks`) Schema (`packages/schema`) + `/v1/champions/:id` response + typed client in `apps/desktop/src/lib/api`; keep the old fields until K.5 so nothing breaks. Owner deploys.
- [x] **K.4** DONE Dec 9 2026 (desktop typecheck, unit and champion e2e pass) UI: new `BuildBlock` component (types, runes, items column, spells with the Flash-key setting, skill order), used on the champion page; Common / Win rate toggle; smaller icons; blitz-style chips and arrows; reduce motion respected.
- [x] **K.5a** DONE Dec 9 2026 (api 444/444, e2e 82/82) Champion page: old Items / Runes blocks and old build panel removed from the page; BuildBlock has loading and empty states.
- [x] **K.6a** DONE Dec 9 2026 (desktop 186 unit, e2e pass) Setup page uses `BuildBlock`; import writes the lit type, rune page and spell pair from `blocks`. Also: aligned panel layout, compact runes, low-data items behind "+N rare" (owner).
- [x] **K.6b** DONE Dec 9 2026 (desktop 194 unit, lcu-core 136, typecheck; e2e not run) Setup page runes are CLICKABLE: pick the primary and secondary tree, click runes per row and shards, to make a custom rune page (rules: 1 keystone + 3 in the primary tree, 2 from different rows of the secondary, 3 shards; rune data from Data Dragon `runesReforged`); the custom page is what gets imported (existing import path, one click, compliance as before).
- [x] **K.5b-1** DONE Dec 9 2026 (typecheck, desktop 194 unit, web build; e2e not run) `BuildPanel.tsx` deleted; `RunesColumn.tsx` and `SkillBlock.tsx` split out (no behaviour change).
- [x] **K.5b-2** DONE Dec 9 2026 (lcu-core 146, desktop 194 unit, typecheck; e2e not run) Item-set import and overlay follow the new `blocks` order (`buildItemSetFromType`, `overlayBuild`); old formats kept only as a fallback until K.5b-3.
- [x] **K.5b-3a** DONE Dec 9 2026 (lcu-core 122, desktop 194 unit, typecheck, web build; e2e not run; no deploy) Client and lcu-core: `pageBuild.ts` and the old item-set / `resolveSetup` fallbacks removed; everything reads `blocks`.
- [x] **K.5b-3b** Backend and schema (redeploy): drop the old `ChampionBuild` fields, `BuildVariant`, `computeBuild` / `buildVariants` output and their dead tests (`build.ts`, `buildKinds.ts`, `app.ts`).
- [x] **K.8a** the order also lists the 4th to 6th legendary items as plain items, no "Then" row.
- [x] **K.7** DONE (owner, Dec 13: fine). Owner: deploy, check Ezreal, an ADC with 6 items, a support, a jungler, a mid laner with tier 3 boots; report what is wrong.

### L. Champion page UI refinement (owner request Dec 10 2026; VISUAL ONLY: no data, logic or API change; one sub-step per chat turn; reuse the tokens in `index.css`, no new colors outside them except the semantic ones named below)
- [x] **L.1** DONE Dec 10 2026 (desktop typecheck, 194 unit, web build; layout NOT seen in a real window). Grid and cards: wide build block = left column ~65% (runes, then spells + skill order) and right column ~35% (items: starter, core, boots, situational), no staircase; page cards get an elevated surface (~3-4% brighter than the canvas = the `surface` token, solid) and a `1px rgba(255,255,255,.06)` border; section spacing 28px. Files: `BuildBlock.tsx`, `ChampionPage.tsx`, `index.css`.
- [x] **L.2** DONE Dec 10 2026 (desktop typecheck, 194 unit, web build; e2e not run, look NOT seen). Filter bar: closed pills show the selection in `#F3F4F6` medium and the game count smaller and muted (`#9CA3AF`, compact `178.1k`); open menus keep the full `178,155 games`; low-sample counts tinted amber in the list. Adaptive counts stay. (`FilterBar.tsx`)
- [x] **L.3** DONE Dec 10 2026 (desktop typecheck, 194 unit; look NOT seen in a real window). Hero and KPI strip: deeper vignette behind name and role tags, crisp border on the portrait; Tier letter with semantic color (B bronze/amber, A/S emerald/cyan, S+ gold). (`ChampionPage.tsx`, `StatStrip.tsx`)
- [x] **L.4** DONE Dec 10 2026 (desktop typecheck, 194 unit; look NOT seen). Runes and skill order: inactive runes 20% to 35% opacity, ring/glow on the active keystone; 1-18 header as a pill bar, Q/W/E/R badges blue/teal/purple/amber. (`RunesColumn.tsx`, `SkillBlock.tsx`)
- [x] **L.5** DONE Dec 10 2026 (desktop typecheck, 194 unit, web build; look NOT seen; also the owner's filter-menu request, see STATUS). Charts (patch history, win rate by game length): faint horizontal gridlines, full-width dashed 50% baseline, soft gradient under the line. (`PatchPanel.tsx`, `LengthPanel.tsx`)
- [x] **L.6** DONE Dec 10 2026 (desktop typecheck, 194 unit, web build; look NOT seen). Tables: `tabular-nums` and right-aligned numeric columns in Patch History and Matchups; subtle zebra (2% white) or row hover; `LOW DATA` as a muted outline pill (REVERTED Dec 10 by the owner: stays gold). (`HistoryPanel.tsx`, `RelationsPanel.tsx`)
- [x] **L.7** DONE Dec 10 2026 (owner request after K.7; typecheck, 194 unit, web build; look NOT seen). Draft setup page gets the same look: elevated cards (`BuildBlock.tsx` uses `CARD_ELEVATED` in both layouts, the `glass` wrapper of the setup layout is gone), solid panels via `.setup-page .glass` (background only), 28px spacing, crisp portrait border (`PickSetup.tsx`, `index.css`). Layout, wide runes grid and the pick/import logic unchanged.

### M. Speed (owner report Dec 10 2026: pages and draft slow, app start sometimes 30 to 60 s; measured from the owner's PC: /v1/champions 2.7 to 5.2 s, /v1/champions/Ezreal about 4 s, relations 1.1 s, build 0.5 s, filters 0.17 s)
- [x] **M.1** DONE Dec 10 2026 (API typecheck, 439 API tests incl. `champCache.test.ts`; NOT measured on the VPS). Backend: champion list scan (`scanOf`: grouped rows, bans, match count) cached 10 min with single-flight and shared by every role view; champion detail, build and relations cached 10 min (`cachedScan`); `server.ts` warms `/v1/filters`, `/v1/champions`, `/v1/draft/data` at start and every 10 min + 5 s. Needs redeploy.
- [x] **M.1b** DONE Dec 10 2026 (API 440 tests, desktop 194; after the owner's timings: list and the rest 0.13 to 0.19 s once cached, but a COLD `/v1/champions/Ezreal` took 8.9 s). `GET /v1/champions/:id?lite=1` returns the summary with empty builds/runes/matchups (no item WPA over every game row); the app's `getChampion` (`http.ts`) always sends `lite=1` because nothing in the app reads those three fields (the page uses `/build` and `/relations`). Full detail without `lite` is unchanged. Needs redeploy.
- [x] **M.2a** DONE Dec 10 2026 (desktop typecheck, 199 unit incl. `prefetch.test.ts`, web build; e2e not run). `keepSameChampion` placeholder on the champion/build/relations/lengths/patches hooks (build opt-in, off on the draft setup page), dimmed sections while waiting, champion page starts from the cached champions list, `staleTime` 5 min, `prefetchChampion` on `ChampLink` hover/focus. No redeploy.
- [x] **M.2b** DONE Dec 10 2026 (desktop typecheck, 201 unit, web build; e2e not run). `useChampionList` keeps the previous list (dimmed) on Champions and Tier List; hover/focus prefetch on their rows and chips (`useChampionPrefetch`). No redeploy.
- [x] **M.4** DONE Dec 10 2026 (owner: apply the speed fix everywhere; more than 4 files on purpose). 30 min query cache, startup prefetch, previous answer kept (dimmed) on matches/profile/radar/patch changes/draft, radar and recap averages cached 10 min. Desktop 203 unit, API 442, e2e 82 of 83 (the old TH2/PH2 region count fails). Needs redeploy.
- [x] **M.3** CLOSED Dec 11 (M.3a DONE Dec 11: pool/recap parallel, patch-trends warmed. M.3b DONE Dec 11: 5 roles share one patch scan, radar/recap references cached 6 h, `scripts/explain-scans.mjs`; M.3c DONE Dec 11: per-patch cached scans, two patches only, `b_match` index; M.3d DONE Dec 11: one grouped radar scan + warm-up; M.3e = recap baseline, only if slow) If still slow after M.1/M.2: Node SQLite (`DatabaseSync`) is synchronous and blocks the whole server while a query runs, so one slow query delays every other request; options: indexes on `participants` for the filter columns (check `EXPLAIN QUERY PLAN`), pre-aggregated tables updated by the collector, or a worker thread for scans.
- [x] **M.5** Dec 11 (owner: VPS unreachable about 2 min, often): `slowLog.ts` logs slow handlers and event loop blocks; M.6 = fix the cause the log names.
- [x] **M.6** Dec 11: champion relations/lengths share the cached all-champion scan; multi-patch views cached 6 h.
- [x] **M.7** Heavy read queries in a worker thread (WAL + busy_timeout) so one query cannot freeze the server.
- [x] **M.8** Faster cold champion queries (covering indexes).
- [ ] **M.9** Faster draft stats, only if the owner still sees it.
- Backlog: a champion opened from a Tier List role still shows its main role; pass the role along.
- [x] **O.1** DONE Dec 11 (owner: do the product list except longer ban history). `backend.spec.ts` region count 18 to 16 (TH2/PH2 removed); Situational list shows 12 solid items, the rest behind `+N more` / `Show fewer` (`ItemGrid` `limit`, `SITUATIONAL_SHOWN` in `BuildBlock.tsx`).
- [x] **O.2** Default patch fallback: when the newest patch has fewer than N games (assumed 500, make it one constant), the default filter uses the last 2 patches; the filter bar says which. API + desktop.
- [x] **O.3a** DONE Dec 11. Per-rune stats in the API: `runeStats` on every build type (`schema`, `build.ts`, `buildBlock.ts`, `buildView.ts`; no `store.ts` or route change needed). Needs redeploy.
- [x] **O.3b** DONE Dec 11. Per-rune tooltips (pick rate, shrunk win rate, raw rate, 95% range, games, LOW DATA under 50, `sr-only` text) from `runeStats`: `runeTip.ts` + `RunesColumn.tsx`. Nothing shown on old backends without `runeStats`.
- [x] **O.3c** DONE Dec 12 (desktop typecheck, 218 unit incl. 13 in `runeTip.test.ts`; e2e and the look not run). Rune tooltip as a styled card: icon, name, description (Data Dragon `longDesc`, else `shortDesc`, markup stripped by `runeParagraphs`), WR / Games / PR footer plus raw rate, 95% range and LOW DATA. `RuneTooltip.tsx` (portal, fixed position, stays in the window, hover and focus, Escape or scroll closes), `RunesColumn.tsx`, `runeTip.ts` (`runeTipData`), `ddragon.ts` (`desc` in `useRuneLookup`). One component serves the champion page and the draft setup page. No redeploy.
- [x] **O.5** DONE Dec 12 (desktop typecheck, 224 unit incl. `GameText.test.ts`; e2e and the look not run). Items and abilities get the same hover card as runes, and all descriptions use League's colours: `GameText.tsx` (markup parser: bold stats and passives, damage/mana/health colours, `font color` only as plain #rrggbb, tinted toward the theme text colour for the light theme), `HoverCard.tsx` (shared portal card, `useInCard` stops nesting), `GameIcon.tsx` (item, ability, rune cards), `ddragon.ts` (`useItemData` with description and price, ability description / cooldown / cost / range; `useItemNames` shares its request), `RuneTooltip.tsx` on the shared card. Fix: ability cost type `{{ abilityresourcename }}` uses the champion's `partype` (`abilityCost`, 4 tests). Backlog: item card with the build's games and win rate; screen reader text for the descriptions.
- [x] **O.5b** DONE Dec 12 (typecheck, 231 unit incl. `spellInfo.test.ts`; look not seen). Summoner spell cards: description and cooldown from summoner.json (`parseSpellInfo`, `useSpellInfo`; `useSummonerSpells` now selects from the same cached request, `lcu-core` untouched), card in `GameIcon` `Spell`.
- [x] **Q.1** DONE Dec 13 (api 474/474, `buildKinds.share.test.ts` 4 new; needs redeploy; real data not seen). (owner Dec 13) Why does Twitch have no AP build? Read-only `scripts/diag-builds.mts <Champion> <ROLE|ALL>`: types the API shows, every full-core game's name before the cut (with the cut line), top core sets per name, games with 2 or 3 AP items in the core. Smoke-tested on a fake DB only. Dec 13 result (timeline games only, after the script fix): Twitch ADC has 7,209 full-core timeline games; Crit 89.1%, Crit / On-Hit 4.5%, AP 3.9% (278 games), cut 5.0% (361), so only Crit shows; naming is correct. Over all roles AP is 8.2%, over half of AP Twitch is off ADC. Owner chose to lower it: `MIN_BUILD_SHARE` 0.05 to 0.03 in `buildKinds.ts` (50 game minimum and cap of 4 builds unchanged), so Twitch ADC shows Crit, Crit / On-Hit and AP. After redeploy check Twitch ADC and 2-3 other champions with the script.
- [x] **Q.2** DONE Dec 13, owner: all 7 points fine, spell cards stay as they are. (owner) One-go check of everything not yet seen: the 7-point list in STATUS.md "Next Step" (deploy status, item / skill / rune / spell cards, card position and themes, K.7 and the older unseen looks). Owner replies "all fine" or the numbers that are wrong.
- [x] **Q.3** DONE Dec 13 (api 474/474; needs redeploy; real data not seen). Twitch AP hidden on "last 5 patches, Emerald+" but shown on 26.23: not the data (diag with the same filters: Crit and AP shown, AP 6.0%), but the persisted response cache (`kv` table survives restarts, 6 hours for multi-patch filters). Fix: `BUILD_CACHE_VERSION = 2` in the build route's cache key (`app.ts`); raise it when build logic changes. `scripts/diag-builds.mts` takes `--rank`, `--patch`, `--region`, `--db` and prints a per-patch share table.
- [x] **O.4** Draft model: bot-lane 2v2 matchup term in `draft-engine`, then re-run `scripts/backtest-draft.mjs` at 2-3x the games and keep the term only if the backtest improves.
  - [x] **O.4a** DONE Dec 11. The term as the two cross matchups (ADC v enemy support), measured in the backtest only (`botlane.ts`, `backtest.ts`); the report ends with KEEP or DROP; the script defaults to 450k games. A full duo-v-duo term is too sparse to measure.
  - [x] **O.4b** CLOSED Dec 11, **DROP** (owner's run, 449,292 games): log loss with minus without -0.0000 (se 0.0001). No app change; the backtest keeps reporting the term.

### D. Overlay (Rust involved; unverified until run on the owner's machine)
- [x] **D.1** Overlay card content: runes and summoner spells removed; skill order, starting items, build order kept; boots follow the champion-page rule (already did). File: `app/Overlay.tsx`.
- [x] **D.2** Pure position-clamping function (per monitor, scale factor, fallback to primary top-left if the saved monitor is gone) with tests. File: `packages/lcu-core/src/overlay.ts` + test.
- [x] **D.3** Settings store: `overlayPositions` (per monitor id, logical px) + `overlayMonitor`, `setOverlayPosition`/`resetOverlayPosition`, version 2, `migrateUi(old, version)` (the v1 cleanup only runs for stores older than 1), tests in `lib/store.test.ts`. File: `lib/store.ts`.
- [x] **D.4 (done, unverified on a real game; see STATUS)** Rust + overlay UI: the overlay is draggable AT ANY TIME during a game, no setting and no move mode (owner request Nov 2026): hold the left mouse button on the card and move it anywhere on screen (Tauri `startDragging()` on mousedown). Only the card area takes the mouse; the rest of the screen stays click-through (window sized to the card, click-through switched by whether the cursor is over the card, polled in Rust; check the window does not take keyboard focus, e.g. no-activate, so the game keeps focus). On release the spot is clamped with `clampOverlayPosition` (monitors listed from Rust) and saved with `setOverlayPosition`. Sends no input to the game. Files: `src-tauri/src/overlay.rs`, `lib.rs`, `capabilities/overlay.json`, `app/Overlay.tsx`. Unverified until run on the owner machine (needs borderless/windowed game).
- [x] **D.5 (done)** Settings UI: only the corner presets and a "Reset position" button (no "Move overlay" mode: dragging works in game); fix the overlay hint text, it still lists runes and says nothing about dragging. File: `app/Settings.tsx`.
- [x] **D.7** (owner request Nov 2026) Overlay: bottom caption removed; start items hide 45 s after the overlay appears (`startItemsLeftMs`, plain timer). CLOSED: owner says the current timing is enough, no change. Exact "from game start" and "hide when bought" need Live Client Data (P3, compliance re-check first) and are not planned.
- [x] **D.6** `docs/COMPLIANCE.md`: overlay is still a static pre-game card; it is always click-through; on Windows a low-level mouse hook takes (swallows) only a LEFT-button press that starts on the card and moves the window with the cursor; right/middle clicks, hover and everything else pass to the game untouched; the hook reads button and cursor position and never sends input; no input to the game, no game state read; also fix the line saying it is fully click-through.

### F. Import test seam
- [x] **F.1** DROPPED (owner, Nov 20 2026): no more mock LCU or test-seam work; everything is built for and checked in the desktop app. (Was: inject `lcu()` into `lib/importer.ts` and add an item-set endpoint to the mock LCU.)

### E. Phase 2 remainder (each is a spec/verify first, then code)
- [x] **E.1 (spec, docs only)** DONE: `docs/DRAFT_TAGS.md`. Choose a real source for draft layer B tags (engage, peel, poke, scaling, waveclear). Output: short note in `docs/` and a revised E.2. No guessing from class tags.
- [x] **E.2** (audit Nov 20 2026: ranked picks EXIST (top 6 by win probability for your role, delta, reason, pool note) but show no sample size / LOW DATA per row = FIXED E.2b (games + LOW DATA per row); win-probability bar EXISTS (animated, band, source, top factors, labelled heuristic) = OK; pool overlay EXISTS (toggle, role-cut pool, "You:" note, ban weighting), toggle was silent without Riot ID or pool = FIXED E.2a; auto-accept stays unbuilt (compliance), hover/lock/ban buttons exist) Verify and finish the Draft UI items marked "?" in 6.1 (ranked picks, win-probability bar, personal pool overlay): list what exists, fix gaps one per step.
- [x] **E.2c to E.2f (revised E.2, see `docs/DRAFT_TAGS.md`)** E.2c scaling data (win rate by game length) DONE, E.2d scaling in model + UI DONE, E.2e peel data (heals/shields on teammates, new columns) DONE, E.2f peel in team comp + UI DONE. Engage and Waveclear deferred, Poke dropped.
- [x] **P.1 to P.2 (profile overview, owner request Nov 20 2026, modelled on OP.GG / DPM.lol)** P.1 Champion performance + Role performance from the latest 20 games of the chosen queue: sidebar on windows 1600 px and wider, an Overview tab on narrower ones (`ProfileSidebar.tsx`, `lib/profileStats.ts`) DONE. P.2 DONE without pings (dropped by the owner: Riot ping art not allowed). Window is now the latest 50 games (client pages by 20). P.2 Played with (teammates seen in 2+ of those games, linking to their profiles): a backend `/v1/players/:riotId/overview` over the cached matches, schema + API client, two more panels. Backlog: season-long stats need stored history, not just the latest 20 games.
- [x] **P.4a** DONE Dec 17 2026 (owner request: profile like DPM.lol / OP.GG): profile icon + level badge and Ranked Flex card on the Profile header (schema `flex?` / `iconId?`, `mapping.ts`, `ddragon.ts`, `Profile.tsx`; cache key `profile2:`). Not seen in the real app; needs redeploy.
- [x] **P.4b1** DONE Dec 17 2026: `GET /v1/players/:riotId/champions` (`championStats.ts` + test, schema `PlayerChampionStats`): games, wins, KDA parts, KP, DMG/m, CS/m, last 5 per champion over the latest 50 (up to 100) games of a queue. Not season totals (needs stored history).
- [x] **P.4b2** DONE Dec 17 2026 (not seen in the app). Profile "Champions" tab: `http.ts` (+ mock) + `useChampionStats`, one component with sortable headers, "low data" under 50 games, best win rate / most played / in form cards, tab in `Profile.tsx`.
- [x] **P.4d1** DONE Dec 17 2026 (`player_games`, `playerHistory.ts`, route `/history`; nothing calls it yet) (owner request, before P.4b3) Stored player history, backend: SQLite table of the player's own participant row per match (champion, role, queue, win, KDA, CS, damage, duration, team kills, start time), filled from Riot incrementally (only ids newer than the newest stored one), read via `read(...)` worker, never in-memory `cached` only. Fixes "profile only loads ~20 games": matches stop being re-fetched from Riot (rate limit), match-history pages come from the store first.
- [x] **P.4d2** DONE Dec 17 2026 (route answers from stored season games; `?limit=` kept until P.4d3). Champions route = latest season total: ids from the season start (`startTime`), synced in the background into the P.4d1 table, answer from the table at once with `syncing` / `loaded of total` fields so the first view is instant and fills in. No 50 / 100 limit.
- [x] **P.4d3** DONE Dec 17 2026 (not seen in the app): Champions tab shows the season, progress line, polls while syncing, no 50 / 100 chips; profile open prefetches it. Champions tab frontend: drop the 50 / 100 chips, show "Season <year>" + games counted + a progress line while syncing; queue chips stay; `staleTime` and `keepSameId` like the stats pages, prefetch on profile open.
- [x] **P.4d4** (frontend part done Dec 17: shared query options, `staleTime`, prefetch on profile open / queue chip hover, 20-game pages; the store part moved to P.4d5) Fast loading of the new rank cards / queue tabs (Solo, Flex): same pattern as the rest (shared query options, `staleTime`, prefetch on hover / profile open, skeleton only on first load), plus match history loading many more games per scroll (bigger pages, earlier prefetch) using the store.
- [x] **P.4d5** (done Dec 17; season rows only, older games via Riot path = backlog) Match history from the stored rows: `matches` route reads match ids / queue filter from `player_games` (no Riot id call) and builds the rows from stored data where it can, so profiles open fast and scroll far; falls back to Riot for games not stored yet. Backend, needs a redeploy.
- [x] **T.1** (owner request Dec 17, done Dec 18) Settings page: from one long column to a multi-column layout that uses the whole window width (section cards in a responsive grid, 2 to 3 columns by width, min window 1100 px, keyboard order kept).
- [x] **T.2** (owner request Dec 17, done Dec 18) Draft options: the checkmark settings now on the Draft page move behind a gear icon on the Draft page that opens Settings at a new "Draft" section; all of them are set there and persisted in the app (same store as the other settings, survive restarts). Draft page keeps only what is needed during a draft. Read the Draft page + Settings + `lib/store` first; list which options move in the step's reply.
- [x] **P.4b3** DONE Dec 18 (after P.4d1-P.4d4) Gold diff @15 column where a stored timeline exists (with its sample size). Split Dec 18 (too many files for one step):
  - [x] **P.4b3a** backend, done Dec 18: `store.playerGoldDiffs` (read name `playerGoldDiffs`), `gamesToChampionStats(rows, goldDiffs)`, `/champions` season route adds `goldDiff15` + `timelineGames` per champion (`ChampionStatsEntry`, optional).
  - [x] **P.4b3b** frontend, done Dec 18 (column hidden when the backend sends no `timelineGames`): sortable "Gold diff @15" column in `ChampionsTab` / `championTable.ts` with `timelineGames` as sample size, "low data" under 50 games (the same rule), "-" where none; a tooltip says it is a correlation from games with a stored timeline only.
  - Backlog: a player's own games only have a diff when the collector also stored that match (not every game of a profile). To cover more, fetch the timeline for the player's own games into `player_games` (costs Riot calls).
- [ ] **P.4c** Profile extras (backlog, one line each, owner to pick): peak rank / previous season ranks (needs stored history), per-champion expandable rows, Teammates and Opponents sub-tabs under Champions, queue chips on the Champions tab, win-rate trend bar in the header.
- [x] **E.3** Ban recommendation function (pure, tested) in `packages/draft-engine`. ALREADY DONE (found Nov 20 2026): `recommendBans` in `personal.ts` (pool-weighted, tested in `personal.test.ts`).
- [x] **E.4** Ban panel in the Draft screen using E.3. ALREADY DONE: `Draft.tsx` + `BanSuggestions` in `DraftPanels.tsx`, ban phase only (owner request 2).
- [x] **E.5** API: lane diffs (gold/CS/XP at 10/15/20) per matchup from timeline games. DONE Nov 20 2026: new nullable `participants.lane`, `extractTimeline` reads `participantFrames`, `store.laneDiffs`, optional `RelationLine.lane` on matchups (`LaneDiff[]`). Games stored before this have no lane data until re-fetched.
- [x] **E.6** UI: lane-diff columns in the matchup table. DONE Nov 20 2026 (file is `apps/desktop/src/app/RelationsPanel.tsx`, not `components/`): Gold/CS/XP switch, 10/15/20 min columns, pure `lib/laneDiff.ts`.
- [x] **E.7** API: per-game performance grade vs your own average and rank average. DONE Nov 20 2026: `PostGameRecap.grade` (`vsRank`, `vsYou`: `GameGrade` score 0..100, letter S/A/B/C/D, games, low, measures), pure `services/api/src/grade.ts`.
- [x] **E.8** UI: grade on the Recap screen. DONE Nov 20 2026: the Recap already had one client-side grade (repo vs plan); it now shows rank AND own-games grades with games and LOW DATA (`lib/recapGrade.ts`), and the backend grade (E.7) uses the same stats-core `performanceScore`/`perfGrade` scale.
- [x] **E.9** Patch changes tab: link to the official patch notes. DONE Nov 20 2026: URL pattern verified against Riot's pages for 26.12/26.16/26.21/26.22 (`lib/patchNotes.ts`), `components/ExternalLink.tsx` (new tab + Copy link). Backlog: `tauri-plugin-opener` so links open the system browser for sure (Rust, Cargo.toml, capability, lockfiles: needs owner OK).
- [x] **E.10** Overlay works when Apex starts mid-game: read the locked champion from the gameflow session (Rust + `lcu-core`).
- [x] **E.11** Overlay hotkey via the global-shortcut plugin. DROPPED (owner decision Nov 20 2026): did not work with the game focused; removed again, no replacement button.

### R. Skill radar (first P3 item, split Nov 20 2026; the per-game performance score is already done as E.7/E.8)
- [x] **R.1** Pure `skillRadar` in `packages/stats-core/src/radar.ts` (+ `radar.test.ts`, 8 tests): five axes (fighting = KDA, farming = CS/min, damage/min, economy = gold/min, vision/min) from a player's games vs a caller-supplied reference, scored 0..100 with the shared `performanceScore`/`perfGrade` scale; totals over totals; LOW DATA under 10 games; no overall under 3 axes. DONE Nov 20 2026.
- [x] **R.2a** API (split from R.2, Nov 20 2026): `GET /v1/players/:riotId/radar?queue=&role=` (`services/api/src/radar.ts`, route in `app.ts`, `store.radarReference`, schema `PlayerRadar`, 12 tests in `radar.test.ts`). The player's latest 50 games in one role (default most played) vs the collected Ranked Solo average of that role (own rank tier with 30+ games, else all ranks; totals over totals). The collector stores no vision score, so the vision axis has no reference and is skipped. DONE Nov 20 2026. The match loader of `/overview` is now the shared `latestGames` helper.
- [x] **R.2b** Client: `ApexApi.getRadar(riotId, queue?, role?)` in `packages/schema` + `lib/api/http.ts`, `useRadar` in `lib/api/index.ts` (copy `getOverview`/`useOverview`), a unit test for the query params.
  - Backlog (one line): store `visionScore` in `participants` (collector, new column) so the vision axis gets a rank reference.
- [x] **R.3** DONE Nov 20 2026 (`components/SkillRadar.tsx`, `RadarPanel` in `ProfileSidebar.tsx`, pure geometry `lib/radarChart.ts` + 7 tests; role chips, LOW DATA chip, empty states for no reference / under 3 axes; not verified in the real app). UI: radar chart (SVG, drawn-in, reduce-motion aware, axis values in tooltips with sr-only text) on the Profile overview, LOW DATA chip, wording says "compared with the rank average, not who deserved to win". Strengths/weaknesses text (best/worst axis with evidence) is a later step.
- [x] **R.4** DONE Nov 20 2026 (`lib/radarInsight.ts` + 6 tests, rows in `SkillRadar.tsx`). Strengths and weaknesses on the radar panel: pure `radarInsights(radar)` in `apps/desktop/src/lib/radarInsight.ts` (+ test) from `best`/`worst`: a strength only if its score is 5+ above 50, a weakness only if 5+ below; shows axis, value vs rank average, % difference, games; nothing under LOW DATA, without a reference or with under 3 axes. Wording stays "compared with the average".

- [x] **P3.1** DONE Nov 20 2026 (split from "champion pool analysis"): pure `poolInsight` in `apps/desktop/src/lib/poolInsight.ts` (+ tests) from `usePool` (latest 20 games of any queue + mastery): shape (focused / balanced / wide by top-3 share), one-trick (6+ games and 50%+), dusty mastery (20k+ points, no recent game); null under 10 games. Shown as `PoolChips` at the top of Champion performance in `ProfileSidebar.tsx` (no separate panel: the sidebar was crowded). Not verified in the real app. Later P3.x ideas: per-role pool (`byRole`), comfort picks, pool win rates over a longer window / queue-aware pool endpoint.
- [x] **P3.2** DONE Nov 20 2026 (split from "win rate by length and advanced filters"): `GET /v1/champions/:id/lengths` (`services/api/src/app.ts`, `store.championLengths`, `LENGTH_CURVE_SEC` 20/25/30/35 min -> 5 buckets, counts only, patch/region/rank filters, role default = busiest), schema `ChampionLengths`/`LengthBucket`, pure `lengthCurve` in `packages/stats-core/src/lengthCurve.ts` (shrunk toward the champion's own overall rate, Wilson, badge; 4 tests). Not verified against real data.
- [x] **P3.3** DONE Nov 20 2026: client `getChampionLengths` (schema `ApiClient`, `http.ts`, `useChampionLengths`), `app/LengthPanel.tsx` on the champion page above Patch history (zoomed curve + table, sample sizes, low-data badge, correlation tooltip), pure `lib/lengthAxis.ts` (3 tests). Real Ahri MID data: flat curve (47.6% under 20 min, 50-52% elsewhere). Not verified in the real app.
- [x] **P3.3b** DONE Nov 20 2026 (owner request after seeing P3.3): Patch history and game length merged into one `app/HistoryPanel.tsx` (patch left, length right, one shared role switch, stacks below `xl`); changes now sit in the value cell as small grey brackets via `InlineDelta` (`components/Delta.tsx`), so the patch table has 5 columns instead of 7. `PatchPanel` / `LengthPanel` take `role` and render only their body. Not verified in the real app; e2e (`champions.spec.ts` patch test, unchanged) not run.
- [ ] **P3.4** NEXT: pick from advanced filters (queue-agnostic / rank-tier groups) or duo detection; split into one line first.

- [x] **RC** DONE Nov 20 2026 (RC.3: `lib/useApexRing.ts`, `Home.tsx`, `Profile.tsx`; not verified in the real app or against real Riot cut-offs). Master+ LP ring as progress to the next cut-off (split Nov 20 2026; replaces the full gold ring from `lpRing`). **RC.1** DONE: `GET /v1/ladder/:platform/cutoffs` (`cutoffs.ts`, `riot.apexLeague`, schema `ApexCutoffs`, 1 h cache, 6 tests): lowest LP in the Grandmaster and Challenger lists. **RC.2** DONE Nov 20 2026 (`apexRing` + 8 tests in `lpRing.ts`, `useCutoffs`, `getCutoffs` + http test; gold ring stroke 4 instead of 6): client: `getCutoffs` in `packages/schema` + `http.ts`, `useCutoffs(platform)` in `lib/api/index.ts`, `apexRing(tier, lp, cutoffs)` in `lib/lpRing.ts` (Master: LP / GM cut-off; Grandmaster: (LP - GM cut-off) / (Challenger cut-off - GM cut-off); Challenger: full ring, LP above the cut-off; fall back to the full gold ring when a cut-off is missing). **RC.4** DONE Nov 20 2026 (seat-based cut-offs, see STATUS): the lowest LP of Riot's lists sat below the real cut-off (NA 1887 vs about 1982) because the lists are re-cut once a day; `apexCutoffs` now pools Master + Grandmaster + Challenger by LP and reads the last Challenger / Grandmaster seat (`APEX_SEATS`, from Riot support), falling back to the list minimum. **RC.3** DONE: UI in `Home.tsx` / `Profile.tsx`: ring + one line ("142 LP to Grandmaster"), wording that cut-offs are today's and Riot updates tiers on its own schedule. Not verified against real Riot data.
- [x] **L** DONE Nov 21 2026 (L.3 not seen in the real app yet) Leaderboard tab (owner request Nov 21 2026, named "Leaderboard" not "Ladder"; split into three steps; the backend routes keep `/v1/ladder`). Master+ ladder per region: filters Solo/Duo or Flex, Challenger / Grandmaster / Master, region; rows = rank, name, LP, top 3 champion icons side by side, win rate % with W/L (maybe a small bar); every row links to the player's profile. **L.1** DONE Nov 21 2026 (backend; owner confirmed the list route on real EUW data: puuid, lp, wins, losses, tier present, 300 Challenger): `GET /v1/ladder/:platform?queue&tier&offset&limit` and `GET /v1/ladder/:platform/players/:puuid` (`ladder.ts`, `riot.accountByPuuid`, `apexLeague` takes a queue, schema `LadderPage/LadderRow/LadderPlayer`, 5 tests). **L.2** DONE Nov 21 2026: client layer `getLadder` / `getLadderPlayer` in schema `ApexApi` + `http.ts` (+ 3 tests), `useLadder` / `useLadderPlayer` in `lib/api/index.ts`. **L.3** DONE Nov 21 2026: `app/Leaderboard.tsx`, `lib/leaderboard.ts` (+ 4 tests), route `/leaderboard`, `NAV` entry (Trophy icon, so the sidebar and Ctrl+K list it), lazy page. Filters Solo/Duo + Flex, Challenger / Grandmaster / Master (multi-select), region (starts on your own region); 50 per page; names and champions load per row near the screen; the whole row links to the profile once the name is known.

### S. Server-hosted backend (owner request Dec 1 2026: backend + collector run online 24/7 so the app works for anyone; owner has a PERSONAL Riot key (does not expire, low limits), no monetisation planned)
Decisions: keep SQLite (one file on the server's persistent disk, no separate database service); same Fastify process runs API + collector; Postgres only if load ever needs it. Until the production key: private use (owner + testers) behind an access token, not a public release.
- [x] **S.1** DONE Dec 1 2026: `HOST` (default 127.0.0.1), optional `APEX_ACCESS_TOKEN` (every route but `/health` needs `Authorization: Bearer`; server refuses to start on a non-local HOST without a token unless `APEX_OPEN=1`), `DB_PATH` documented. `config.ts`, `server.ts`, `app.ts`, `.env.example`, `access.test.ts` (5 tests).
- [x] **S.2** DONE Dec 1 2026 (`lib/backend.ts` + 6 tests, 3 http tests; not seen in the real app): Client: new setting `accessToken` (store, persisted), sent as `Authorization: Bearer` by `lib/api/http.ts` and by the raw fetches in `lib/collector.ts` and `Settings.tsx` `testBackend`; Settings fields for backend address + token; `Test connection` tells "unreachable" from "wrong token". Error texts stop saying "local backend / pnpm api" when the address is not local.
- [x] **S.3** DONE Dec 1 2026 (files: `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `Caddyfile`, `.env.server.example`, `docs/DEPLOY.md`; install + start + token behaviour tested outside Docker, image build and Caddy NOT run here): Server: `Dockerfile` (Node 22, `pnpm --filter @apex/api start`, volume `/data`) + `docker-compose.yml` + HTTPS reverse proxy (Caddy); written guide in `docs/DEPLOY.md` for a small EU VPS (owner does the clicking: create server, point a name at it, run the compose). 
- [x] **S.4** DONE (Dec 1 2026, owner kept a FRESH server database, so no `apex.db` upload; daily backup = `scripts/backup-db.sh` + cron, see `docs/DEPLOY.md`). Original text: Move the data: upload the owner's current `apex.db` to the server, start there, check `/v1/collector` shows the old counts and the collector running; switch the app to the server address; stop the local collector. Backup job for the DB file (daily copy).
- [x] **S.7** DONE Dec 11 (VPS disk at 84%): `backup-db.sh` keeps 3, compresses while copying (peak about 1.5x DB, was 2x), checks free space first, one run at a time, cleans up after failures. Run on the VPS Dec 11 (owner): ok, 1.4G backup, 22 GB free. Old patches: already limited to 5 (`KEEP_PATCHES`, pruned on start), nothing to do. Backlog: off-server backups.
- [ ] **S.5** Before a public release (owner Dec 1 2026: do everything EXCEPT the production key application; no key yet, not releasing yet). Split: **S.5a** DONE Dec 1 2026: per-client request limit (`clientLimit.ts` + 8 tests, `CLIENT_RATE_PER_MIN`, `TRUST_PROXY`, 429 + Retry-After, runs before the token check). **S.5b** DONE Dec 1 2026: single-flight in `cached()` (overlapping identical requests share one Riot call), unknown Riot IDs remembered 5 min (`acctmiss:`), `?fresh=1` floored at 30 s, response cache older than 7 days pruned at start and every 6 h (`Cache.prune`, keeps `acct:`/`acctp:`), `cacheS5b.test.ts` 7 tests; the other routes were already cached. **S.5c** DONE Dec 1 2026: `APEX_ADMIN_TOKEN` + header `X-Apex-Admin` for collector start/stop (shared token alone gets 403 when set; unset = old behaviour), client field in Settings > Data > Advanced, `adminToken.test.ts`. **S.5d** DONE Dec 1 2026: open mode (no shared token) only with `APEX_OPEN=1` + `CLIENT_RATE_PER_MIN` > 0 + `APEX_ADMIN_TOKEN` (`exposure.ts`, 6 tests, compose no longer requires the token); the app already sent no header for an empty token. **Out of scope until a production key exists:** the key application and anything that depends on its limits.
**S.6** DONE Dec 1 2026 (owner request): the app has no shared access token any more; the hosted backend runs open (`APEX_OPEN=1` + per-IP limit + `TRUST_PROXY=1`) with only the admin token for collector start/stop. 401 = "private backend" message. Needs the server flipped to open mode.

### P3 and later (split into single-purpose steps only when one becomes NEXT)
Skill radar: see R above; strengths/weaknesses insights; champion pool analysis; ML draft model (layers C and D); win rate by length and advanced filters; ARAM/Arena collection and stats; duo detection; notifications; patch notes reader; friends list; local player notes. Then P4 (pro data, leaderboards, sharing, localization, AI coaching, sync, smurf estimate) and P5 (plugins, duo board, mobile, web).

## 9. Riot compliance guardrails (PDF section 12, condensed; repo detail in `docs/COMPLIANCE.md`)
1. Register the product, use a production key when available, follow the Developer Policies, show the required legal disclaimer ("isn't endorsed by Riot Games...").
2. **No hidden information.** Overlay only uses data the game exposes to the player. No automatic enemy cooldown tracking, no fog-of-war info. Manual click timers are fine.
3. **No gameplay automation or input injection.** LCU auto-accept and auto-import only as optional, default OFF, reviewed against current policy.
4. No harassment or doxxing: notes stay local; smurf score labelled as an estimate; no MMR estimates.
5. Monetization must comply with Riot's rules on charging for stats products (decide before any paid feature).
6. Data Dragon / Community Dragon asset rules; own rank emblems and role glyphs (Riot's are not allowed).
7. Repo specifics: Brawl and League Classic data not aggregated or shown; no names in ranked champ select; no power-spike alerts.

## 10. Quality, security, performance
- Tests: stats-core (Wilson, Bayes) with golden values; LCU event handling against the mock; collector (rate limit, rank filter); API contract via `@apex/schema`; Playwright e2e for UI.
- Budgets: cold start under 2 s, tab switch under 100 ms, draft eval under 150 ms, overlay CPU/GPU negligible.
- Security: Riot key only in `services/api/.env` and on the backend; opt-in telemetry; graceful offline mode; signed installers/updates later.
- Accessibility: keyboard navigation, screen-reader labels, colorblind-safe palette, reduce-motion setting.

## 11. Open decisions, risks and known limits
- Decide personal vs commercial (monetization rules) and business model before any paid feature.
- Riot key: dev key allows about 3 games/s in total; only a production key raises collection speed.
- Risks: LCU or overlay changes after patches (keep the adapter layer in `lcu-core`); policy violations (check section 9 before building); biased stats (shrinkage, intervals, transparency); scope creep (one step per turn).
- Known limits: data fills in over time (rune pages, damage profiles and timelines only for newly collected games); variants need 10+ games; LP history only from Apex lookups; overlay is one of four corners, needs Borderless mode, build fetched once at lock-in.
