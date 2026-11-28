# SEO-API Authentication

## Overview

All SEO-API endpoints require authentication via API key (`X-API-Key` header or
`Authorization: Bearer`). Unauthenticated requests return `401 Unauthorized`.

## Security Model (how the API actually works)

There is no database and no stored key. The server accepts a request key **only if
its SHA-256 hash matches one of the hashes** in the operator-declared environment
variable `SEO_API_KEYS_SHA256` (comma-separated hex). This means:

- **No plaintext key is ever stored** — even a leaked `.env` exposes only hashes,
  which cannot be reversed to recover the key.
- Comparison is **timing-safe**, so a caller can't infer key length/characters from
  response latency.
- Unknown/missing keys return a **generic 401** with no format hints that could aid
  brute force.

**Generate a key and register its hash (operator, on deploy):**
```bash
# pick a strong key
KEY="$(openssl rand -hex 24)"
# register only its hash in the environment:
echo -n "$KEY" | shasum -a 256 | awk '{print $1}'   # -> put this in SEO_API_KEYS_SHA256
```

## Sending a request (client)

```bash
# API key:
curl -X POST https://your-deployment.vercel.app/api/seo/roi \
  -H "X-API-Key: <your-raw-key>" \
  -H "Content-Type: application/json" \
  -d '{"searchVolume": 5000, "position": 3, "conversionRate": 0.05, "revenuePerConversion": 50, "monthlyInvestment": 1000, "timeframe": 12}'

# Same key as a Bearer token:
curl -X POST https://your-deployment.vercel.app/api/seo/roi \
  -H "Authorization: Bearer <your-raw-key>" \
  -H "Content-Type: application/json" \
  -d '{"searchVolume": 5000, "position": 3, "conversionRate": 0.05, "revenuePerConversion": 50, "monthlyInvestment": 1000, "timeframe": 12}'
```

The raw key used at the client is the **only** secret; the server sees only its
hash. Rotate a key by generating a new one and replacing its hash in the env var
(nobody can recover the old one from the repo).

## Protected Endpoints

All endpoints under `/api/seo/` and `/api/geo/` require authentication:

### SEO Endpoints
- `POST /api/seo/roi` — ROI from SEO metrics
- `POST /api/seo/keyword-density` — keyword density
- `POST /api/seo/meta-check` — meta validation
- `POST /api/seo/page-speed` — page speed score
- `POST /api/seo/readability` — readability
- `POST /api/seo/serp-preview` — SERP preview

### GEO Endpoints
- `POST /api/geo/eeat-signals` — E-E-A-T signals
- `POST /api/geo/entity-density` — entity references
- `POST /api/geo/answer-structure` — answer structure
- `POST /api/geo/quotability` — quotability
- `POST /api/geo/aeo-audit` — AEO composite
- `POST /api/geo/citability` — block-level citability
- `POST /api/geo/schema-generator` — JSON-LD schema generation
- `POST /api/geo/internal-links` — internal cross-link suggestions
- `POST /api/geo/evaluation-prompt` — evaluation prompts

## Implementation Details

### Authentication Flow

1. **Request Received:** Endpoint calls `validateAuth(req)`.
2. **Extract:** Bearer token (`Authorization: Bearer <key>`) or `X-API-Key`.
3. **Validate:** SHA-256 of the candidate is compared (timing-safe) to each hash in
   `SEO_API_KEYS_SHA256`.
4. **Access:** Match => proceed (returns a stable `keyId` for rate-limiting/usage);
   no match => generic 401.

Every endpoint follows this pattern:
```typescript
import { validateAuth } from '@/lib/auth';

export async function POST(req: NextRequest) {
  const auth = validateAuth(req);
  if (!auth.valid) return auth.response!;
  // ... handler logic
}
```

### Environment Variable

| Variable | Required | Description                                   |
|----------|----------|------------------------------------------------|
| `SEO_API_KEYS_SHA256` | Yes | Comma-separated SHA-256 hashes of accepted API keys |

## Error Responses

### 401 Unauthorized
```json
{ "error": "Missing authentication: provide a valid API key via `Authorization: Bearer <key>` or `X-API-Key: <key>`" }
```
Also returned (generic) when the key hash does not match any allowed hash.

### 400 Bad Request
```json
{ "error": "Invalid JSON body" }
```

## Deploying Securely

1. Generate a strong key and register **only its hash** in `SEO_API_KEYS_SHA256`
   (see above). **Never commit the raw key.**
2. Set the env var in Vercel / your host — do not put it in a committed file.
3. Confirm unauthenticated requests return `401` before enabling clients.

## Support

For auth issues or to rotate a key, contact the deployment operator. Keys are per-deployment; there is no central registry by design.
