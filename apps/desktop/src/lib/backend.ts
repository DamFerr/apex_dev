/** Helpers for talking to the Apex backend, which may run on this PC or on a server (S.2). Pure, so they are easy to test. */

/** Address of the backend on this PC (`pnpm api`). Only used when chosen on purpose (Settings > Data > Advanced, or VITE_APEX_BACKEND_URL). */
export const LOCAL_BACKEND = "http://127.0.0.1:8787";

/** The hosted Apex backend. Built-in default, so nobody has to type an address; `VITE_APEX_BACKEND_URL` overrides it at build time. */
export const DEFAULT_BACKEND = "https://apex-api.damferr.online";

/**
 * Default backend address for a fresh install: `VITE_APEX_BACKEND_URL` when set (for example the local backend while developing the API),
 * otherwise the hosted server. An unusable value falls back to the hosted server.
 */
export function defaultBackendUrl(configured: unknown): string {
  return (typeof configured === "string" && normalizeBackendUrl(configured)) || DEFAULT_BACKEND;
}

/** True when the address points at this computer (localhost, 127.x, ::1). Anything else is a hosted backend. */
export function isLocalBackend(base: string): boolean {
  try { const h = new URL(base).hostname.replace(/^\[|\]$/g, ""); return h === "localhost" || h === "::1" || /^127\./.test(h); }
  catch { return true; } // an unparsable address is shown with the local wording; Settings rejects it before saving
}

/** `X-Apex-Admin` header (S.5c), only when an admin token is set. Sent only with collector start/stop, never with normal requests. */
export function adminHeaders(adminToken: string): Record<string, string> {
  const t = adminToken.trim();
  return t ? { "X-Apex-Admin": t } : {};
}

/** Error text for "could not connect": names the real cause for a local backend, and does not tell remote users to run `pnpm api`. */
export function unreachableText(base: string): string {
  return isLocalBackend(base) ? `Local backend not reachable at ${base}. Start it with "pnpm api".` : `Backend not reachable at ${base}. Check the address and your internet connection.`;
}

/** Message for a 401: the backend still runs in private mode (shared access token). The app has no access token any more (S.6), so this backend cannot be used. */
export const PRIVATE_BACKEND_TEXT = "This backend is private (it asks for an access token, which Apex no longer uses). Ask its owner to open it, or change the backend address in Settings > Data > Advanced.";

/** Message for a 403 on collector start/stop: the backend wants the owner's admin token. */
export const ADMIN_TOKEN_TEXT = "The backend needs the admin token to start or stop the collector. Enter it in Settings > Data > Advanced.";

/** Normalises what the user typed: trims, adds http:// when missing, drops trailing slashes. Returns null when it is not a usable http(s) address. */
export function normalizeBackendUrl(input: string): string | null {
  let v = input.trim().replace(/\/+$/, "");
  if (!v) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = `http://${v}`;
  try { const u = new URL(v); return u.protocol === "http:" || u.protocol === "https:" ? v : null; } catch { return null; }
}

export type BackendCheck = "ok" | "no-key" | "private" | "unreachable";

/**
 * Settings > Test connection. `/health` is always open, so it only proves the server is there; `/v1/collector` is protected on a private
 * backend, so a 401 there means "reachable but private". That is how "unreachable" and "private" are told apart.
 */
export async function checkBackend(base: string, fetchImpl: typeof fetch = fetch): Promise<BackendCheck> {
  let health: { ok: boolean; hasKey: boolean };
  try {
    const r = await fetchImpl(`${base}/health`);
    if (!r.ok) return "unreachable";
    health = (await r.json()) as { ok: boolean; hasKey: boolean };
  } catch { return "unreachable"; }
  try {
    const r = await fetchImpl(`${base}/v1/collector`);
    if (r.status === 401) return "private";
  } catch { return "unreachable"; }
  return health.ok && health.hasKey ? "ok" : "no-key";
}
