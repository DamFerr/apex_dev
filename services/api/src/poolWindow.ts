/** Games the pool endpoint counts: `?games=` between 20 (default, the draft) and 50 (the profile sidebar). */
export const poolGames = (raw: string | undefined): number => { const n = Math.floor(Number(raw)); return Number.isFinite(n) ? Math.min(50, Math.max(20, n)) : 20; };
