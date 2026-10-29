import { NextRequest, NextResponse } from 'next/server';
import { validateAuth } from './auth';
import { enforceRateLimit, rateLimitHeaders } from './rate-limit';

/**
 * Shared guard for every SEO-API route. Wraps auth + rate limiting + error
 * handling + standard headers so endpoints stay thin (content logic only).
 *
 * Recommended route shape:
 *   import { apiHandler, ApiError } from '@/lib/api-handler';
 *   export async function POST(req: NextRequest) {
 *     return apiHandler(req, async ({ json }) => {
 *       const { content } = await json();
 *       if (!content || typeof content !== 'string') {
 *         throw new ApiError(400, '`content` (string) is required');
 *       }
 *       return { success: true, data: buildAEOScore(content) };
 *     });
 *   }
 */

/** Typed error the handler maps to an HTTP status. */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiHandler(
  req: NextRequest,
  fn: (ctx: { json: () => Promise<any>; auth: { valid: boolean; keyId: string } }) => Promise<any>
): Promise<NextResponse> {
  // 1. Auth
  const auth = validateAuth(req);
  if (!auth.valid) return auth.response!;

  // 2. Rate limit (keyed by keyId when authed, IP otherwise)
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || req.headers.get('x-real-ip')
    || 'unknown';
  const rl = await enforceRateLimit(auth.keyId, ip);
  if (!rl.allowed) return rl.response!;

  try {
    const result = await fn({ json: () => req.json(), auth });
    return NextResponse.json(result, { headers: rateLimitHeaders() });
  } catch (e: any) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.message }, { status: e.status, headers: rateLimitHeaders() });
    }
    // Invalid JSON body from req.json()
    if (/JSON/i.test(e?.message || '')) {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400, headers: rateLimitHeaders() });
    }
    return NextResponse.json({ error: 'Server error' }, { status: 500, headers: rateLimitHeaders() });
  }
}

// CORS helper (matching the README's `Access-Control-Allow-Origin: *` claim)
export function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-API-Key',
  };
}

export { validateAuth, enforceRateLimit };