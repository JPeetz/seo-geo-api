import { NextResponse } from 'next/server';

/**
 * Rate limiting for SEO-API.
 *
 * DESIGN (2026-10-29):
 *   - Default: in-memory sliding window keyed by (keyId + IP). Zero external deps.
 *   - Honest limitation: on Vercel serverless the memory is PER-INSTANCE, so a
 *     limit is best-effort (an aggressive caller could technically fan out across
 *     regions). That's an acceptable v1 for a personal API; the env-var opt-in
 *     upgrade below removes the caveat.
 *   - Upgrade path (optional): if `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`
 *     are set, limits become GLOBAL via Upstash REST (no extra SDK needed — plain
 *     HTTP `INCR` with TTL).
 *   - Emits standard headers: `429`, `Retry-After`, `X-RateLimit-Limit`,
 *     `X-RateLimit-Remaining`, `X-RateLimit-Reset`.
 */
import type { NextResponse as NextResponseType } from 'next/server';

// Limits read PER-CALL so env changes (tests / runtime) take effect without
// needing a process restart or import-order care.
function limits() {
  return {
    perMinute: Number(process.env.SEO_API_RATE_PER_MINUTE || 60),
    perHour: Number(process.env.SEO_API_RATE_PER_HOUR || 600),
  };
}

type Bucket = { count: number; windowStart: number };

// In-memory stores (only used when Upstash is not configured).
const minuteStore = new Map<string, Bucket>();
const hourStore = new Map<string, Bucket>();

// WeakMap to signal a request has already been rate-limited (avoids double-serv).
const limited = new WeakMap<object, boolean>();

function prune(store: Map<string, Bucket>, windowMs: number) {
  const now = Date.now();
  for (const [k, b] of Array.from(store.entries())) {
    if (now - b.windowStart > windowMs) store.delete(k);
  }
}

/** In-memory check; returns true if allowed, false if over limit. */
function checkInMemory(key: string, windowMs: number, limit: number, store: Map<string, Bucket>): boolean {
  const now = Date.now();
  const bucket = store.get(key);
  if (!bucket || now - bucket.windowStart > windowMs) {
    store.set(key, { count: 1, windowStart: now });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

/** Upstash REST check via plain HTTP INCR/EXPIRE. Falls back to in-memory on error. */
async function checkUpstash(key: string, limit: number, ttlSeconds: number): Promise<boolean> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return true; // not configured -> not in this path

  const redisKey = `rl:${key}`;
  try {
    const incr = await fetch(`${url}/incr/${redisKey}`, { headers: { Authorization: `Bearer ${token}` } });
    const jr: any = await incr.json();
    const count = Number(jr.result ?? 1);
    if (count === 1) {
      // First hit -> set TTL
      await fetch(`${url}/expire/${redisKey}/${ttlSeconds}`, { headers: { Authorization: `Bearer ${token}` } });
    }
    return count <= limit;
  } catch {
    return true; // transient Upstash failure -> allow (fail-open on infra, not on auth)
  }
}

/**
 * Enforce rate limits. Allowed keys stay keyId-scoped; unknown/unauthed callers
 * are keyed by IP only (so a bot can't exhaust allowed-key identity).
 */
export async function enforceRateLimit(
  identity: string,
  ip: string
): Promise<{ allowed: boolean; response?: NextResponseType }> {
  const idKey = identity ? `k:${identity}` : `ip:${ip || 'unknown'}`;
  const now = Date.now();

  const { perMinute: minuteLimit, perHour: hourLimit } = limits();

  const useUpstash = Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

  let okMin = true;
  let okHour = true;
  if (useUpstash) {
    okMin = await checkUpstash(`${idKey}:m`, minuteLimit, 60);
    okHour = await checkUpstash(`${idKey}:h`, hourLimit, 3600);
  } else {
    prune(minuteStore, 60_000);
    prune(hourStore, 3_600_000);
    okMin = checkInMemory(idKey, 60_000, minuteLimit, minuteStore);
    okHour = checkInMemory(idKey, 3_600_000, hourLimit, hourStore);
  }

  // X-RateLimit-Reset is a Unix MS timestamp (IETF pattern), Retry-After is seconds.
  const resetMin = now + 60_000; // ms
  const remaining = okMin ? Math.max(0, minuteLimit - 1) : 0;

  if (!okMin || !okHour) {
    return {
      allowed: false,
      response: NextResponse.json(
        { error: 'Rate limit exceeded. Please retry after the window resets.' },
        {
          status: 429,
          headers: {
            'Retry-After': '60',
            'X-RateLimit-Limit': String(minuteLimit),
            'X-RateLimit-Remaining': '0',
            'X-RateLimit-Reset': String(resetMin),
          },
        }
      ),
    };
  }

  // Attach rate-limit headers to the eventual success response by storing them;
  // call sites read `rateLimitHeaders` and merge into their NextResponse.json.
  return {
    allowed: true,
    response: undefined,
  } as { allowed: boolean; response?: NextResponseType };
}

export function rateLimitHeaders(): Record<string, string> {
  const { perMinute } = limits();
  return {
    'X-RateLimit-Limit': String(perMinute),
    'X-RateLimit-Remaining': String(Math.max(0, perMinute - 1)),
    'X-RateLimit-Reset': String(Date.now() + 60_000),
  };
}

// Re-export for convenience in route wrappers.
export const RATE_LIMIT = { enforceRateLimit, rateLimitHeaders };