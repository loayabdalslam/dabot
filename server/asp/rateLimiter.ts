/**
 * Sliding-window Rate Limiter per Bot / Provider / ASP Client.
 * Prevents runaway loops and respects user-configured requests-per-minute limits.
 */
export class RateLimiter {
  private windows = new Map<string, number[]>();

  checkAndConsume(key: string, limitPerMinute: number): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
    const limit = Math.max(1, limitPerMinute);
    const now = Date.now();
    const cutoff = now - 60_000;
    const prev = (this.windows.get(key) || []).filter((ts) => ts > cutoff);

    if (prev.length >= limit) {
      const oldest = prev[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + 60_000 - now) / 1000));
      this.windows.set(key, prev);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    prev.push(now);
    this.windows.set(key, prev);
    return { allowed: true, remaining: limit - prev.length, retryAfterSeconds: 0 };
  }

  getUsage(key: string, limitPerMinute: number): { used: number; limit: number } {
    const cutoff = Date.now() - 60_000;
    const prev = (this.windows.get(key) || []).filter((ts) => ts > cutoff);
    return { used: prev.length, limit: Math.max(1, limitPerMinute) };
  }
}
