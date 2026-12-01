/**
 * Per-client request limit (S.5a). One Riot key is shared by every user of a hosted backend, so no single client may flood it.
 * Sliding window per client key (the IP address). Pure and clock-injectable so it is easy to test.
 */
export interface ClientLimitResult { ok: boolean; /** seconds until a request is allowed again (0 when ok) */ retryAfterSec: number; remaining: number }

export class ClientLimiter {
  private hits = new Map<string, number[]>();
  private lastSweep = 0;
  constructor(private limit: number, private windowMs = 60_000, private now = () => Date.now(), private maxClients = 10_000) {}

  /** Counts one request for `key` and says whether it may go on. Rejected requests are not counted, so waiting clears the block. */
  take(key: string): ClientLimitResult {
    const t = this.now();
    this.sweep(t);
    let s = this.hits.get(key);
    if (!s) { s = []; this.hits.set(key, s); }
    while (s.length && t - s[0] >= this.windowMs) s.shift();
    if (s.length >= this.limit) return { ok: false, retryAfterSec: Math.max(1, Math.ceil((this.windowMs - (t - s[0])) / 1000)), remaining: 0 };
    s.push(t);
    return { ok: true, retryAfterSec: 0, remaining: this.limit - s.length };
  }

  /** Forgets idle clients (at most once per window) and caps the table, so memory cannot grow without bound. */
  private sweep(t: number) {
    if (t - this.lastSweep < this.windowMs && this.hits.size <= this.maxClients) return;
    this.lastSweep = t;
    for (const [k, s] of this.hits) if (!s.length || t - s[s.length - 1] >= this.windowMs) this.hits.delete(k);
    if (this.hits.size > this.maxClients) this.hits.clear(); // under attack from very many addresses: start over rather than run out of memory
  }
}
