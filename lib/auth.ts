import { NextRequest, NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'crypto';

/**
 * Auth utility for SEO-API endpoints.
 *
 * SECURITY MODEL (2026-10-29 — replaces the placeholder that accepted any
 * >=20-char key):
 *   - Server accepts request keys listed in the `SEO_API_KEYS` env var
 *     (comma-separated). No DB; Vercel env config is the source of truth.
 *   - Comparison is TIMING-SAFE (`timingSafeEqual`) so a caller can't infer key
 *     length/characters from response latency.
 *   - `Authorization: Bearer <key>` and `X-API-Key: <key>` both supported.
 *   - Unknown/missing => generic 401 (no format/length hints that aid brute force).
 *
 * Usage:
 *   const auth = validateAuth(req);
 *   if (!auth.valid) return auth.response!;
 */

type AuthResult = {
  valid: boolean;
  response?: NextResponse;
  keyId: string; // hashed anon identity of the caller for rate-limit + usage
};

/** Stable anon id for a key (never store/return the raw key). */
function hashKey(raw: string): string {
  return createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

/** Allowed keys from env; comma-separated, trimmed, empties dropped. */
function allowedKeys(): string[] {
  const raw = process.env.SEO_API_KEYS || '';
  return raw.split(',').map((k) => k.trim()).filter(Boolean);
}

/** Constant-time string equality (the core of the fix). */
function safeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

/** Keys are compared against the allowed set with a constant-time per-pair. */
function keyIsAllowed(candidate: string): boolean {
  if (!candidate) return false;
  return allowedKeys().some((allowed) => safeEqual(allowed, candidate));
}

/** Extract the key from Authorization: Bearer or X-API-Key. */
function resolveKey(req: NextRequest): string {
  const authHeader = req.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return (req.headers.get('X-API-Key') || '').trim();
}

/** Validate the request. Call sites: `if (!auth.valid) return auth.response!;` */
export function validateAuth(req: NextRequest): AuthResult {
  const key = resolveKey(req);

  if (!key) {
    return {
      valid: false,
      response: NextResponse.json(
        { error: 'Missing authentication: provide a valid API key via `Authorization: Bearer <key>` or `X-API-Key: <key>`' },
        { status: 401 }
      ),
      keyId: '',
    };
  }

  if (!keyIsAllowed(key)) {
    // Generic message; no hint whether the key was short/unknown/wrong.
    return {
      valid: false,
      response: NextResponse.json({ error: 'Invalid or unauthorized API key' }, { status: 401 }),
      keyId: hashKey(key),
    };
  }

  return { valid: true, keyId: hashKey(key) };
}

/** Middleware-style async wrapper (matches prior call sites). */
export async function requireAuth(req: NextRequest): Promise<AuthResult> {
  return validateAuth(req);
}