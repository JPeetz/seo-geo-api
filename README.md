# SEO + GEO + AEO API

> REST API + visual interface for SEO, **GEO** (Generative Engine Optimization) and **AEO** (Answer-Engine Optimization) analysis — built for [AgentForge](https://agent-forge.co) autonomous content workflows. Ships with an optional **MCP proxy** (`mcp/`) so AI agents call the live API directly.

Deployable on Vercel in one click. All endpoints accept `POST` with `Content-Type: application/json` and return structured JSON. **Authentication required** — all endpoints require a Bearer token or API key. See [AUTH.md](./AUTH.md) for setup. All SEO/GEO/AEO algorithmic endpoints are self-contained; the GEO evaluation prompt endpoint returns a pre-built prompt your agent feeds into its own OpenRouter call — no LLM runs on this server.

**Toolset:** 6 SEO scans (keyword density, readability, meta, SERP preview, ROI, page speed), 9 GEO/AEO signals (entity density, answer structure, quotability, E-E-A-T, AEO audit, citability, JSON-LD schema generation, internal-link suggestions, evaluation prompt), plus an API-key–gated MCP proxy that exposes every tool to agents as callable functions.

---

## Quick Deploy

```bash
git clone https://github.com/JPeetz/seo-api.git
cd seo-api
npm install
npm run dev

# Deploy to Vercel
npx vercel --prod
```

**The deployment needs one env var:** `SEO_API_KEYS_SHA256` — the SHA-256 hash(es)
of the API key(s) your server will accept. Generate a key and register only its hash:

```bash
echo -n 'your-strong-random-key' | shasum -a 256 | awk '{print $1}'   # put this in SEO_API_KEYS_SHA256
```

---

## Optional MCP proxy (for AI agents)

`mcp/` is a stdio MCP server that exposes every endpoint as a callable tool to an
AI agent (e.g. Hermes, Claude, Codex). It calls the **deployed** API over HTTP —
single source of truth, so scoring never drifts from the server.

**You configure it with your own API key** (the repo contains no key):

```bash
cd mcp
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt          # mcp<2.0, httpx
export SEO_API_URL=https://your-deployment.vercel.app   # optional, defaults to this repo's live URL
export SEO_API_KEY=<your-raw-key>                       # SAME key that authenticates to the API
.venv/bin/python server.py                              # runs as stdio MCP
```

Register it in your agent (Hermes example):
```yaml
mcp_servers:
  seo-api:
    command: /abs/path/to/seo-geo-api/mcp/.venv/bin/python
    args:
      - /abs/path/to/seo-geo-api/mcp/server.py
    env:
      SEO_API_KEY: <your-raw-key>
```

**11 tools:** `seo_keyword_density`, `seo_readability`, `seo_meta_check`,
`geo_entity_density`, `geo_answer_structure`, `geo_quotability`, `geo_eeat_signals`,
`geo_aeo_audit`, `geo_citability`, `geo_schema_generator`, `geo_internal_links`.

---

## Authentication

**All endpoints require authentication.** Provide either:

1. **Bearer Token** — `Authorization: Bearer <key>`
2. **API Key** — `X-API-Key: <key>`

Requests without authentication return `401 Unauthorized`.

> ⚠️ **You must configure your own API key.** This repository ships **without any
> key or secret** — no API key, token, or password is committed anywhere. The
> server validates keys against **SHA-256 hashes** declared by the operator in the
> `SEO_API_KEYS_SHA256` **environment variable** (comma-separated hex hashes). Even
> if an env file leaks, it exposes **no usable key**.
>
> Before you deploy, generate a key and tell the server only its hash:
> ```bash
> echo -n 'your-strong-random-key' | shasum -a 256 | awk '{print $1}'   # put this in SEO_API_KEYS_SHA256
> ```
> Then call the API with the **raw key** in the header (the server never stores it).
> See [AUTH.md](./AUTH.md) for the full setup and hardening notes.

```bash
# Example with Bearer token
curl -X POST https://your-deployment.vercel.app/api/seo/roi \
  -H "Authorization: Bearer <your-raw-key>" \
  -H "Content-Type: application/json" \
  -d '{"searchVolume": 5000, "position": 3, ...}'

# Example with API key
curl -X POST https://your-deployment.vercel.app/api/seo/roi \
  -H "X-API-Key: <your-raw-key>" \
  -H "Content-Type: application/json" \
  -d '{"searchVolume": 5000, "position": 3, ...}'
```

---

## API Overview

| Group | Endpoint | Type | Description |
|-------|----------|------|-------------|
| SEO | `/api/seo/keyword-density` | Algorithmic | Keyword frequency and density |
| SEO | `/api/seo/readability` | Algorithmic | Flesch score and grade level |
| SEO | `/api/seo/meta-check` | Algorithmic | Title and description validation |
| SEO | `/api/seo/serp-preview` | Algorithmic | Google SERP display data |
| SEO | `/api/seo/roi` | Algorithmic | SEO ROI projection |
| SEO | `/api/seo/page-speed` | Algorithmic | Core Web Vitals scoring |
| GEO | `/api/geo/entity-density` | Algorithmic | Named entity and fact signal density |
| GEO | `/api/geo/answer-structure` | Algorithmic | Q&A, definition, step pattern detection |
| GEO | `/api/geo/quotability` | Algorithmic | Per-sentence citation-worthiness scoring |
| GEO | `/api/geo/eeat-signals` | Algorithmic | E-E-A-T marker detection |
| GEO | `/api/geo/aeo-audit` | Algorithmic | Answer-Engine Optimization composite (schema, Q/A pairing, direct answer) |
| GEO | `/api/geo/citability` | Algorithmic | Block-level AI citability grades (A–F) |
| GEO | `/api/geo/schema-generator` | Generator | Emits ready-to-embed JSON-LD (Article + FAQPage + Organization + BreadcrumbList) |
| GEO | `/api/geo/internal-links` | Algorithmic | Topical internal cross-link suggestions across a page set |
| GEO | `/api/geo/evaluation-prompt` | Prompt builder | Returns prompts for your agent's LLM — no server LLM call |

All errors return `{ "error": "message" }` with appropriate HTTP status (400 for validation, 401 for auth, 500 for server error).

---

## SEO Endpoints

### `POST /api/seo/keyword-density`

**Input**
```json
{ "content": "string", "keyword": "string (optional)" }
```

**Output**
```json
{
  "success": true,
  "data": {
    "keyword": "string",
    "count": 0,
    "totalWords": 0,
    "density": 0.00,
    "rating": "low | good | high",
    "topKeywords": [{ "word": "string", "count": 0, "density": 0.00 }]
  }
}
```

| Rating | Density range |
|--------|--------------|
| `low`  | < 0.5% |
| `good` | 0.5–3% |
| `high` | > 3% — keyword stuffing |

---

### `POST /api/seo/readability`

**Input**
```json
{ "content": "string" }
```

**Output**
```json
{
  "success": true,
  "data": {
    "fleschScore": 0.0,
    "fleschLabel": "string",
    "gradeLevel": 0.0,
    "gradeLevelLabel": "string",
    "avgSentenceLength": 0.0,
    "avgSyllablesPerWord": 0.00,
    "wordCount": 0,
    "sentenceCount": 0,
    "syllableCount": 0
  }
}
```

| Flesch Score | Label |
|-------------|-------|
| 90–100 | Very Easy |
| 80–89 | Easy |
| 70–79 | Fairly Easy |
| 60–69 | Standard |
| 50–59 | Fairly Difficult |
| 30–49 | Difficult |
| 0–29 | Very Difficult |

---

### `POST /api/seo/meta-check`

**Input**
```json
{ "title": "string", "description": "string", "keyword": "string (optional)" }
```

**Output**
```json
{
  "success": true,
  "data": {
    "titleLength": 0,
    "titleStatus": "short | good | long",
    "descLength": 0,
    "descStatus": "short | good | long",
    "keywordInTitle": true,
    "keywordInDesc": true,
    "titleWidthPx": 0,
    "score": 0,
    "issues": ["string"],
    "suggestions": ["string"]
  }
}
```

| Status | Title | Description |
|--------|-------|-------------|
| `short` | < 30 chars | < 70 chars |
| `good` | 30–60 chars | 70–160 chars |
| `long` | > 60 chars | > 160 chars |

---

### `POST /api/seo/serp-preview`

**Input**
```json
{ "url": "string", "title": "string", "description": "string (optional)" }
```

**Output**
```json
{
  "success": true,
  "data": {
    "domain": "string",
    "displayTitle": "string",
    "displayDescription": "string",
    "titleLength": 0,
    "descLength": 0,
    "titleWidthPx": 0,
    "titleTruncated": false,
    "descTruncated": false,
    "serpPreview": {
      "breadcrumb": "string",
      "title": "string",
      "description": "string"
    }
  }
}
```

---

### `POST /api/seo/roi`

**Input**
```json
{
  "searchVolume": 0,
  "position": 0,
  "conversionRate": 0.0,
  "revenuePerConversion": 0.0,
  "monthlyInvestment": 0.0,
  "timeframe": 0
}
```

**Output**
```json
{
  "success": true,
  "data": {
    "ctr": 0.0,
    "monthlyVisitors": 0,
    "monthlyConversions": 0.0,
    "monthlyRevenue": 0.0,
    "totalRevenue": 0.0,
    "totalInvestment": 0.0,
    "netProfit": 0.0,
    "roi": 0.0,
    "breakEvenMonth": 0,
    "rating": "negative | low | good | excellent"
  }
}
```

CTR values by position (Backlinko 2023): pos 1 = 27.6%, pos 2 = 18.1%, pos 3 = 10.1% ... pos 10 = 1.6%

---

### `POST /api/seo/page-speed`

**Input**
```json
{
  "lcp": 0.0,
  "fid": 0,
  "cls": 0.00,
  "pageSize": 0,
  "httpRequests": 0,
  "ttfb": 0
}
```

**Output**
```json
{
  "success": true,
  "data": {
    "score": 0,
    "rating": "poor | needs-improvement | good",
    "lcpRating": "good | needs-improvement | poor",
    "fidRating": "good | needs-improvement | poor",
    "clsRating": "good | needs-improvement | poor",
    "ttfbRating": "good | needs-improvement | poor",
    "issues": ["string"],
    "passedChecks": ["string"]
  }
}
```

| Metric | Good | Needs improvement | Poor |
|--------|------|-------------------|------|
| LCP | ≤ 2.5s | ≤ 4.0s | > 4.0s |
| FID | ≤ 100ms | ≤ 300ms | > 300ms |
| CLS | ≤ 0.1 | ≤ 0.25 | > 0.25 |
| TTFB | ≤ 800ms | ≤ 1800ms | > 1800ms |

---

## GEO Endpoints

GEO (Generative Engine Optimization) targets citation likelihood by AI systems — ChatGPT, Perplexity, Google AI Overviews, Claude. Different signals from SEO.

### `POST /api/geo/entity-density`

Named entities, statistics, and factual claim density — the primary signals AI engines extract when deciding what to cite.

**Input**
```json
{ "content": "string" }
```

**Output**
```json
{
  "success": true,
  "data": {
    "totalWords": 0,
    "namedEntityCount": 0,
    "statisticCount": 0,
    "factMarkerCount": 0,
    "citationMarkerCount": 0,
    "dateReferenceCount": 0,
    "entityDensityPer100": 0.00,
    "statDensityPer100": 0.00,
    "score": 0,
    "rating": "low | moderate | good | strong",
    "topEntities": ["string"]
  }
}
```

---

### `POST /api/geo/answer-structure`

Detects Q&A patterns, definitions, step structures, and direct answer signals that AI engines prefer to extract and cite.

**Input**
```json
{ "content": "string" }
```

**Output**
```json
{
  "success": true,
  "data": {
    "questionCount": 0,
    "definitionCount": 0,
    "stepPatternCount": 0,
    "conclusionMarkerCount": 0,
    "directAnswerCount": 0,
    "listDensity": 0.0,
    "avgSentenceLength": 0.0,
    "score": 0,
    "rating": "poor | moderate | good | excellent",
    "strengths": ["string"],
    "gaps": ["string"]
  }
}
```

---

### `POST /api/geo/quotability`

Scores individual sentences for citation-worthiness. AI engines preferentially surface specific, assertive, stat-backed sentences.

**Input**
```json
{ "content": "string" }
```

**Output**
```json
{
  "success": true,
  "data": {
    "compositeScore": 0,
    "rating": "low | moderate | good | strong",
    "totalSentencesAnalyzed": 0,
    "avgQuotabilityScore": 0.0,
    "topSentences": [
      {
        "text": "string",
        "score": 0,
        "reasons": ["string"]
      }
    ]
  }
}
```

Scoring factors per sentence: optimal length (10–35 words), contains statistic, power words, clear subject opening, assertive tone, definition pattern.

---

### `POST /api/geo/eeat-signals`

Detects Experience, Expertise, Authority, and Trust markers — the credibility signals both AI engines and Google use to evaluate source quality.

**Input**
```json
{ "content": "string" }
```

**Output**
```json
{
  "success": true,
  "data": {
    "experienceScore": 0,
    "expertiseScore": 0,
    "authorityScore": 0,
    "trustScore": 0,
    "compositeScore": 0,
    "rating": "weak | moderate | good | strong",
    "signals": {
      "experience": ["string"],
      "expertise": ["string"],
      "authority": ["string"],
      "trust": ["string"]
    },
    "gaps": ["string"]
  }
}
```

---

### `POST /api/geo/aeo-audit`

**Answer-Engine Optimization.** Composite AEO score (0–100) from three dimensions — schema presence/validity, Q/A pairing, and direct-answer blocks. Schema is the heaviest weight because structured, self-contained answers are what AI engines extract and cite. FAQPage **depth** now matters: 3+ real Q/A pairs score higher than a sparse one-question FAQ, a sparse FAQ is flagged as a gap, and a bare schema block with zero answers is penalized.

**Input**
```json
{ "content": "string" }
```

**Output**
```json
{
  "success": true,
  "data": {
    "compositeScore": 0,
    "rating": "poor | fair | good | strong",
    "dimensions": { "schema": { "score": 0, "hasSchema": true, "types": [], "valid": true, "faqQuestionCount": 0, "issues": [] }, "qaPairing": { "score": 0 }, "directAnswer": { "score": 0 } },
    "gaps": ["string"]
  }
}
```

---

### `POST /api/geo/citability`

**Block-level AI citability.** Splits content into answer blocks and grades each (A–F) on self-containment, statistical density, and direct-answer quality — the properties that make a passage worth citing wholesale.

**Input**
```json
{ "content": "string" }
```

**Output**
```json
{
  "success": true,
  "data": { "blocks": [{ "text": "string", "grade": "A|B|C|D|F", "score": 0, "reasons": ["string"] }], "averageGrade": "A|B|C|D|F" }
}
```

---

### `POST /api/geo/schema-generator`

**The AEO gold.** Generates ready-to-embed JSON-LD — Article, Organization, **FAQPage** (the strongest AI-citation lever when it carries multiple real Q/A pairs), and BreadcrumbList — from page metadata. Paste the returned `blocksText` straight into your page's `<head>`.

**Input**
```json
{
  "pageUrl": "string (required)",
  "siteName": "string (required)",
  "headline": "string",
  "description": "string",
  "image": "string",
  "datePublished": "string (ISO)",
  "authorName": "string",
  "organizationName": "string",
  "logo": "string",
  "faq": [{ "q": "string", "a": "string" }],
  "type": "article | faq | both (default: both)"
}
```

**Output**
```json
{
  "success": true,
  "data": {
    "blocksText": "string (ready-to-embed JSON-LD)",
    "blockCount": 0,
    "types": ["Article", "Organization", "FAQPage", "BreadcrumbList"],
    "faqQuestionCount": 0
  }
}
```

---

### `POST /api/geo/internal-links`

Topical internal-cross-link suggestions across a page set. Ranks page pairs by **keyword/topic overlap** using the overlap coefficient (overlap / min cardinality) — not Jaccard, which over-penalises short pages. Returns suggested links + orphaned pages.

**Input**
```json
{
  "pages": [{ "url": "string (required)", "title": "string (required)", "content": "string (optional)" }],
  "minScore": 5,
  "maxPerPage": 5
}
```
Requires at least 2 pages.

**Output**
```json
{
  "success": true,
  "data": {
    "suggestions": [{ "from": "url", "to": "url", "score": 0, "matchedTerms": ["string"] }],
    "orphanedPages": ["url"]
  }
}
```

---

### `POST /api/geo/evaluation-prompt`

**The key GEO endpoint.** Returns a pre-built system + user prompt that your AgentForge agent feeds into its own OpenRouter call. No LLM runs on this server — reasoning stays inside your existing agent context, on your key, at your cost.

The server pre-computes all four algorithmic GEO signals and embeds them in the prompt automatically, giving your LLM richer context without extra API calls.

**Input**
```json
{
  "content": "string",
  "targetQuery": "string",
  "includeSignals": true
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `content` | string | ✅ | Article body |
| `targetQuery` | string | ✅ | Conversational query e.g. `"how to optimize content for AI search"` |
| `includeSignals` | boolean | ❌ | Pre-compute algorithmic signals and embed in prompt (default: true) |

**Output**
```json
{
  "success": true,
  "data": {
    "systemPrompt": "string",
    "userPrompt": "string",
    "tokensEstimate": 0,
    "expectedOutputSchema": {
      "citationLikelihood": "number 0–100",
      "dimensions": {
        "factualDensity": "number 0–100",
        "answerDirectness": "number 0–100",
        "authoritySignals": "number 0–100",
        "uniqueInsight": "number 0–100",
        "structuralClarity": "number 0–100",
        "queryAlignment": "number 0–100"
      },
      "topStrengths": ["string"],
      "topIssues": ["string"],
      "rewriteInstructions": ["string"],
      "verdict": "cite-ready | needs-work | not-citable"
    },
    "algorithmicSignals": {
      "entityDensity":   { "score": 0, "rating": "string" },
      "answerStructure": { "score": 0, "rating": "string" },
      "quotability":     { "compositeScore": 0, "rating": "string" },
      "eeat":            { "compositeScore": 0, "rating": "string" }
    }
  }
}
```

| Verdict | citationLikelihood |
|---------|-------------------|
| `cite-ready` | ≥ 75 |
| `needs-work` | 40–74 |
| `not-citable` | < 40 |

**Agent integration pattern:**
```typescript
// 1. Get prompt from API (no LLM on server)
const { systemPrompt, userPrompt } = await fetch('/api/geo/evaluation-prompt', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ content: article.body, targetQuery: article.targetQuery }),
}).then(r => r.json()).then(d => d.data);

// 2. Feed into YOUR OpenRouter call (your key, your model, your context)
const llmResponse = await openRouter.chat({ systemPrompt, userPrompt });

// 3. Parse structured verdict
const verdict = JSON.parse(llmResponse);
// verdict.rewriteInstructions → feed back to Writer agent if verdict !== 'cite-ready'
```

---

## AgentForge Workflow

### Full SEO + GEO audit in one step

```typescript
import { auditArticle } from './lib/seo-audit-agent';
import { geoAuditArticle, makeOpenRouterCaller } from './lib/geo-audit-agent';

async function contentWorkflow(brief, openRouterKey) {
  let article = await writerAgent.generate(brief);
  const caller = makeOpenRouterCaller(openRouterKey);

  for (let attempt = 0; attempt < 3; attempt++) {
    // Run SEO (pure math) and GEO (math + one LLM call) in parallel
    const [seo, geo] = await Promise.all([
      auditArticle(article),
      geoAuditArticle(article, caller),
    ]);

    const pass = seo.verdict === 'pass' && geo.verdict === 'cite-ready';

    if (pass) {
      console.log(`✓ SEO: ${seo.score} · GEO: ${geo.citationLikelihood}`);
      await publisherAgent.post(article);
      return;
    }

    // Merge all instructions and feed back to Writer
    const instructions = [...seo.issues, ...geo.rewriteInstructions];
    console.log(`✗ Rewrite #${attempt + 1} — ${instructions.length} instructions`);
    article = await writerAgent.rewrite(article, instructions);
  }
}
```

### Recommended quality gates

| Signal | Pass threshold |
|--------|---------------|
| SEO keyword density | 0.5–3% |
| SEO Flesch score | ≥ 50 |
| SEO meta score | ≥ 80 |
| GEO citation likelihood | ≥ 75 |
| GEO E-E-A-T composite | ≥ 50 |
| GEO quotability | ≥ 50 |

---

## CORS

All `/api/*` routes have `Access-Control-Allow-Origin: *` — callable from any domain or agent runtime.

---

## Stack

- **Next.js 14** (App Router, TypeScript)
- **Vercel** — zero-config deployment
- **Tailwind CSS** — styling
- No database. All SEO/GEO algorithms are self-contained and run on the server.
- **One required environment variable: `SEO_API_KEYS_SHA256`** — comma-separated SHA-256 hashes of the API keys your server will accept. No key is ever stored in plaintext (see [Authentication](#authentication) and [AUTH.md](./AUTH.md)).

---

## License

MIT · Part of the [AgentForge Ecosystem](https://github.com/JPeetz/agentforge)
