import { LATEST_MIN_GAMES } from "./latestPatches";
import { watchEventLoop } from "./slowLog";
import { buildApp } from "./app";
import { ALL_PLATFORMS, Collector, TIERS } from "./collector";
import { config } from "./config";
import { makeCache, openDatabase } from "./db";
import { ddLoader } from "./ddragon";
import { HostLimiters } from "./rateLimiter";
import { HttpRiot } from "./riot";
import { makeStore } from "./store";
import { workerReads } from "./reads";
import { exposureProblem } from "./exposure";

if (!config.riotKey) {
  console.error("RIOT_API_KEY is missing. Copy services/api/.env.example to services/api/.env and put your key in it.");
  process.exit(1);
}
// A backend that other computers can reach needs the access token, or (public/open mode, S.5d) APEX_OPEN=1 plus the per-client limit and the admin token.
const problem = exposureProblem({ host: config.host, accessToken: config.accessToken, adminToken: config.adminToken, clientRatePerMin: config.clientRatePerMin, open: process.env.APEX_OPEN === "1" });
if (problem) { console.error(problem); process.exit(1); }
// Riot limits each region separately, so each host gets its own limiter. The collector gets COLLECT_SHARE of each window (80% by default).
const limiters = new HostLimiters([{ limit: config.ratePerSecond, ms: 1000 }, { limit: config.ratePer2Min, ms: 120_000 }], undefined, undefined, config.collectShare);
const riot = new HttpRiot(config.riotKey, limiters), db = openDatabase(config.dbPath, (line) => console.warn(line)), store = makeStore(db), cache = makeCache(db);
store.backfillPlatform(config.platform);
const pruned = store.pruneOldPatches(); // only the newest 5 patches are kept; older games are deleted on every start
console.log(`Patches kept: ${pruned.kept.join(", ") || "none yet"}${pruned.removedMatches ? ` (removed ${pruned.removedMatches.toLocaleString()} games of older patches)` : ""}.`);
if (pruned.removedMatches > 0) { // freed space is only reused by SQLite, so shrink the file once after a real cleanup (the collector is not running yet)
  console.log("Shrinking the database file after the cleanup (can take a minute on a big database)...");
  console.log(store.compact() ? "Database file shrunk." : "Could not shrink the database file (not enough free disk space?). Nothing was lost; it is tried again after the next cleanup.");
}
// S.5b: the response cache (match lists, profiles, live games, whole matches) must not grow forever on a server. Entries older than 7 days go, at start and every 6 hours;
// the remembered player names (acct:, acctp:) stay because the search palette uses them. Everything removed is simply fetched again when needed.
const WEEK = 7 * 24 * 3600_000, prune = () => { try { const n = cache.prune?.(WEEK, Date.now(), ["acct:", "acctp:"]) ?? 0; if (n) console.log(`Response cache: removed ${n.toLocaleString()} entries older than 7 days.`); } catch (e) { console.error("Cache cleanup failed:", e instanceof Error ? e.message : e); } };
prune(); setInterval(prune, 6 * 3600_000).unref();
const collector = new Collector(riot, store, { platforms: config.collectPlatforms ?? ALL_PLATFORMS, tiers: config.collectTiers ?? TIERS, pages: config.collectPages, matchesPerPlayer: 20, recrawlMs: 6 * 3600_000, concurrency: config.collectConcurrency, timelineShare: config.collectTimelines, backfillEvery: config.collectBackfill ? 4 : 0 });
// M.7: heavy queries run on 2 worker threads with their own read-only connections, so /health and cached answers keep working while one runs.
// The workers start on the first query, which is after the cleanup and shrinking above.
const reads = workerReads(config.dbPath);
const app = await buildApp({ read: reads.read, riot, cache, dd: ddLoader(), store, collector, defaultPlatform: config.platform, accessToken: config.accessToken, adminToken: config.adminToken, clientRatePerMin: config.clientRatePerMin, trustProxy: config.trustProxy, latestMinGames: LATEST_MIN_GAMES });
await app.listen({ host: config.host, port: config.port }); // default 127.0.0.1 = this computer only; HOST=0.0.0.0 on a server
// M.1 warm-up: the stats answers are cached for 10 minutes, so ask for the default views (latest patch AND all patches, the app uses both) right after start and again just after each expiry; the app then rarely hits a cold (slow) request.
// U.3b1: ONE request at a time (it used to fire about 11 at once, which kept both heavy workers busy for a minute after every start and made user requests wait).
const warmUrls = ["/v1/filters", "/v1/champions", "/v1/draft/data", "/v1/champions?patch=all", "/v1/draft/data?patch=all", "/v1/radar-reference", ...["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"].map((r) => `/v1/patch-trends?role=${r}`)];
let warming = false;
const warm = async () => {
  if (warming) return;
  warming = true;
  try { for (const url of warmUrls) await app.inject({ method: "GET", url, ...(config.accessToken ? { headers: { authorization: `Bearer ${config.accessToken}` } } : {}) }).catch(() => undefined); }
  finally { warming = false; }
};
void warm(); setInterval(() => void warm(), 10 * 60_000 + 5_000).unref();
console.log(`Apex API running on http://${config.host}:${config.port}${config.accessToken ? " (access token required)" : ""}${config.adminToken ? " (admin token for collector start/stop)" : ""} (platform ${config.platform}, limits ${config.ratePerSecond}/s and ${config.ratePer2Min}/2min). The API key is not printed.`);
if (config.autoCollect) { collector.start(); console.log(`Collector started: ${collector.cfg.platforms.length} regions x ${collector.cfg.tiers.length} ranks, ${collector.cfg.concurrency} workers. Pause it any time from Settings.`); }
else console.log("Collector is disabled (COLLECT_DISABLED=1). Resume it from Settings.");
