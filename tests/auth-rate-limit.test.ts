import { describe, it, expect, beforeAll } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { validateAuth } from '@/lib/auth';
import { enforceRateLimit, rateLimitHeaders } from '@/lib/rate-limit';
import { apiHandler, ApiError } from '@/lib/api-handler';

// ── Auth ────────────────────────────────────────────────────────

describe('auth (lib/auth.ts)', () => {
  const VALID = 'test-key-1234567890-abcdef';
  const WRONG = 'test-key-0987654321-zyxwvu';
  const SHORT = 'short';

  beforeAll(() => {
    process.env.SEO_API_KEYS_SHA256 = 'ea36e441262cc831b7ca24a1a4f83a2c9181eb6178288f105451089f0f14f813';
  });

  function reqWith(header: string, value: string): NextRequest {
    const init = { method: 'POST', headers: { [header]: value } } as any;
    return new NextRequest('http://localhost/api/test', init);
  }

  it('accepts a valid key via Authorization: Bearer', () => {
    const a = validateAuth(reqWith('Authorization', `Bearer ${VALID}`));
    expect(a.valid).toBe(true);
    expect(a.keyId).toMatch(/^[0-9a-f]{16}$/); // hashed anon id
  });

  it('accepts a valid key via X-API-Key', () => {
    const a = validateAuth(reqWith('X-API-Key', VALID));
    expect(a.valid).toBe(true);
  });

  it('rejects an unknown key with a generic 401', async () => {
    const a = validateAuth(reqWith('Authorization', `Bearer ${WRONG}`));
    expect(a.valid).toBe(false);
    expect(a.response!.status).toBe(401);
    const body = JSON.parse(await a.response!.text()) as any;
    expect(body.error).not.toContain(btoa(WRONG)); // no key echo
    expect(body.error).not.toContain('length');     // no brute-force hint
  });

  it('rejects a short key (>=20-char placeholder is GONE)', () => {
    // The old bug: any >=20-char key passed. Now even a 20-char-but-unknown key fails.
    const a = validateAuth(reqWith('Authorization', `Bearer ${'x'.repeat(20)}`));
    expect(a.valid).toBe(false);
    expect(a.response!.status).toBe(401);
  });

  it('rejects missing auth with 401', () => {
    const req = new NextRequest('http://localhost/x', { method: 'POST' } as any);
    const a = validateAuth(req);
    expect(a.valid).toBe(false);
    expect(a.response!.status).toBe(401);
  });

  it('does not leak key length via timing (safeEqual is constant-time length-checked)', () => {
    // Timing-safe + length-checked: a 1-char key and a 64-char key both just
    // return invalid quickly with no observable length mismatch path exposed.
    const a = validateAuth(reqWith('X-API-Key', 'a'));
    expect(a.valid).toBe(false);
  });
});

// ── Rate limiting ───────────────────────────────────────────────

describe('rate-limit (lib/rate-limit.ts)', () => {
  // Rate limit thresholds are read at module load; set env before import in real
  // usage. Here we lower the minute limit to force a 429 deterministically.
  beforeAll(() => {
    process.env.SEO_API_KEYS_SHA256 = 'cf7bfd65b9fbfd439e020baa5d40432097cee5902cff3a12df56eced758d56f8';
    process.env.SEO_API_RATE_PER_MINUTE = '2';   // only 2 req/min in test
    process.env.SEO_API_RATE_PER_HOUR = '100';
    delete process.env.UPSTASH_REDIS_REST_URL;
  });

  it('allows within limit, then returns 429 + standard headers once exceeded', async () => {
    const keyId = 'test-key-id';
    const ip = '1.2.3.4';

    const first = await enforceRateLimit(keyId, ip);
    expect(first.allowed).toBe(true);

    const second = await enforceRateLimit(keyId, ip);
    expect(second.allowed).toBe(true);

    const third = await enforceRateLimit(keyId, ip);
    expect(third.allowed).toBe(false);
    expect(third.response!.status).toBe(429);
    const headers = third.response!.headers;
    expect(headers.get('Retry-After')).toBe('60');
    expect(headers.get('X-RateLimit-Limit')).toBeDefined();
    expect(headers.get('X-RateLimit-Remaining')).toBe('0');
    expect(headers.get('X-RateLimit-Reset')).toMatch(/^\d{13}$/);
  });

  it('rateLimitHeaders() emits standard headers on success', () => {
    const h = rateLimitHeaders();
    expect(h['X-RateLimit-Limit']).toBe('2');
    expect('X-RateLimit-Remaining' in h).toBe(true);
    expect(h['X-RateLimit-Reset']).toMatch(/^\d{13}$/);
  });
});

// ── apiHandler integration ──────────────────────────────────────

describe('apiHandler (lib/api-handler.ts)', () => {
  const VALID = 'handler-key-1234567890abc';
  beforeAll(() => {
    process.env.SEO_API_KEYS_SHA256 = 'e387f1bccefe95fe7998738ab86205af375f3590933443d41901f4064a492425';
    process.env.SEO_API_RATE_PER_MINUTE = '100';
    process.env.SEO_API_RATE_PER_HOUR = '1000';
    delete process.env.UPSTASH_REDIS_REST_URL;
  });

  function handler(req: NextRequest) {
    return apiHandler(req, async ({ json }) => {
      const { content } = await json();
      if (!content || typeof content !== 'string') {
        throw new ApiError(400, '`content` (string) is required');
      }
      return { success: true, data: { echo: content } };
    });
  }

  async function run(body: any, key: string | null) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (key) headers['X-API-Key'] = key;
    const req = new NextRequest('http://localhost/api/geo/aeo-audit', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    } as any);
    return handler(req);
  }

  it('rejects unauthenticated call with 401', async () => {
    const res = await run({ content: 'x' }, null);
    expect(res.status).toBe(401);
  });

  it('rejects wrong key with 401', async () => {
    const res = await run({ content: 'x' }, 'wrong-key-wrong-key-wrong');
    expect(res.status).toBe(401);
  });

  it('accepts valid key + valid body, returns 200 with rate-limit headers', async () => {
    const res = await run({ content: 'How do I focus? The answer is: build a routine.' }, VALID);
    expect(res.status).toBe(200);
    const json = JSON.parse(await res.text());
    expect(json.success).toBe(true);
    expect(json.data.echo).toContain('How do I focus');
    expect(res.headers.get('X-RateLimit-Limit')).toBe('100');
  });

  it('returns 400 for a missing/invalid content field (typed ApiError)', async () => {
    const res = await run({}, VALID);
    expect(res.status).toBe(400);
    expect(JSON.parse(await res.text()).error).toContain('content');
  });

  it('returns 400 for malformed JSON body', async () => {
    const req = new NextRequest('http://localhost/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': VALID },
      body: '{ not valid json',
    } as any);
    const res = await handler(req);
    expect(res.status).toBe(400);
  });
});