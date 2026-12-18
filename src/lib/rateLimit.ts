/** Fixed-window rate limiting for the token routes. Pure; tested in scripts/test-platform.ts. */

/** A fixed-window request counter. */
export interface RateWindow {
  startedAt: number;
  count: number;
}

/** Decide whether one more request fits in the window; returns the updated window and, when refused, how long to wait. */
export function takeFromWindow(window: RateWindow | null, now: number, limit: number, windowMs: number): { allowed: boolean; window: RateWindow; retryAfterSeconds: number } {
  const current = window && now - window.startedAt < windowMs ? window : { startedAt: now, count: 0 };
  if (current.count >= limit) return { allowed: false, window: current, retryAfterSeconds: Math.max(1, Math.ceil((current.startedAt + windowMs - now) / 1000)) };
  return { allowed: true, window: { startedAt: current.startedAt, count: current.count + 1 }, retryAfterSeconds: 0 };
}
