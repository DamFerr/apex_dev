/**
 * Startup safety check for a backend that other computers can reach (S.5d). Pure, so it is easy to test.
 * - Local HOST: always fine.
 * - Shared access token set: fine (private/tester mode).
 * - No token = OPEN mode for the public. Allowed only on purpose (APEX_OPEN=1) AND when the per-client limit (S.5a) is on AND the
 *   admin token (S.5c) is set, so nobody can drain the Riot key or stop the collector. Returns the error text, or null when fine.
 */
export interface ExposureCfg { host: string; accessToken: string; adminToken: string; clientRatePerMin: number; open: boolean }

export const isLocalHost = (host: string) => ["127.0.0.1", "localhost", "::1"].includes(host);

export function exposureProblem(c: ExposureCfg): string | null {
  if (isLocalHost(c.host) || c.accessToken) return null;
  if (!c.open) return `HOST is ${c.host} (reachable from outside) but APEX_ACCESS_TOKEN is empty. Set a long random token in .env, or for a public backend set APEX_OPEN=1 together with CLIENT_RATE_PER_MIN and APEX_ADMIN_TOKEN.`;
  const missing = [c.clientRatePerMin > 0 ? "" : "CLIENT_RATE_PER_MIN (above 0)", c.adminToken ? "" : "APEX_ADMIN_TOKEN"].filter(Boolean);
  return missing.length ? `Open mode (APEX_OPEN=1, no access token) also needs ${missing.join(" and ")}, otherwise anyone could drain the Riot key or stop the collector.` : null;
}
