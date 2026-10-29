import { NextRequest, NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'crypto';

/**
 * Auth utility for SEO-API endpoints.
 *
 * SECURITY MODEL (2026-10-29 — replaces the placeholder that accepted any
 * >=20-char key):
 *   - Server accepts request keys whose SHA-256 hash matches one of the hashes
 *     in the `SEO_API_KEYS_SHA256` env var (comma-separated hex hashes). Only
 *     hashes are stored in env — a leaked env file exposes nothing.
 *   - Comparison is TIMING-SAFE (`timingSafeEqual`) so a caller can't infer key
 *     length/characters from response latency.
 *   - `Authorization: Bearer <key>` and `X-API-Key: <key>` both supported.
 *   - Unknown/missing => generic 401 (no format/length hints that aid brute force).
 *
 * Generate a hash for the env var:
 *   echo -n 'your-secret-key' | shasum -a 256 | awk '{print $1}'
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

/** Allowed key HASHES from env; comma-separated hex, trimmed, lowercase. */
function allowedHashes(): string[] {
  const raw = process.env.SEO_API_KEYS_SHA256 || '';
  return raw.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
}

/** Constant-time string equality (the core of the fix). */
function safeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

/**
 * Keys are validated by comparing the SHA-256 of the candidate against the
 * env-declared allowed hashes, constant-time per pair. No plaintext keys stored.
 */
function keyIsAllowed(candidate: string): boolean {
  if (!candidate) return false;
  const candidateHash = createHash('sha256').update(candidate).digest('hex');
  return allowedHashes().some((allowed) => safeEqual(allowed, candidateHash));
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