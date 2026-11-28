# seo-geo-api — Endpoint Reference

All endpoints `POST` with `Content-Type: application/json`. All require auth via
`X-API-Key: <key>` or `Authorization: Bearer <key>`. Errors return
`{ "error": "..." }` with 400 (validation), 401 (auth), 500 (server).

## SEO endpoints

### POST /api/seo/keyword-density
Input: `{ content, keyword? }`. Output: keyword count, density %, rating
(`low|good|high` — good is 0.5–3%), topKeywords.

### POST /api/seo/readability
Input: `{ content }`. Output: fleschScore, gradeLevel, avgSentenceLength,
wordCount, syllableCount. (90–100 Very Easy … 0–29 Difficult.)

### POST /api/seo/meta-check
Input: `{ title, description, keyword? }`. Output: title/desc lengths + status
(`short|good|long`), keyword presence, score, issues, suggestions.

### POST /api/seo/serp-preview
Input: `{ url, title, description? }`. Output: displayTitle/Description,
lengths, truncated flags, serpPreview{breadcrumb,title,description}.

### POST /api/seo/roi
Input: `{ searchVolume, position, conversionRate, revenuePerConversion,
monthlyInvestment, timeframe }`. Output: ctr (Backlinko 2023 curve), monthly
visitors/conversions/revenue, totalRevenue, netProfit, ROI, breakEvenMonth, rating.

### POST /api/seo/page-speed
Input: `{ lcp, fid, cls, pageSize, httpRequests, ttfb }`. Output: score, rating,
per-metric ratings, issues, passedChecks.

## GEO / AEO endpoints

GEO = Generative Engine Optimization (citation by ChatGPT, Perplexity, AI
Overviews, Claude). AEO = Answer-Engine Optimization.

### POST /api/geo/entity-density
Input: `{ content }`. Output: namedEntity/statistic/factMarker/citationMarker/
dateReference counts, density per 100 words, score, rating, topEntities.

### POST /api/geo/answer-structure
Input: `{ content }`. Output: question/definition/step/directAnswer counts,
listDensity, score, rating, strengths, gaps.

### POST /api/geo/quotability
Input: `{ content }`. Output: compositeScore, rating, avgQuotabilityScore,
topSentences[{text,score,reasons}]. Per-sentence: optimal 10–35 words, statistic,
power words, clear subject, assertive tone, definition.

### POST /api/geo/eeat-signals
Input: `{ content }`. Output: experience/expertise/authority/trust scores,
composite, signals{...}, gaps.

### POST /api/geo/aeo-audit
Input: `{ content }`. Output: compositeScore (0–100), rating, dimensions
{schema, qaPairing, directAnswer}, gaps. Schema is heaviest weight. FAQPage depth
matters: 3+ real Q/A pairs score higher than a sparse one-question FAQ; sparse FAQ
is flagged; bare schema with zero answers is penalized.

### POST /api/geo/citability
Input: `{ content }`. Output: blocks[{text,grade,score,reasons}], averageGrade
(A–F). Grades each answer block on self-containment, statistical density,
direct-answer quality.

### POST /api/geo/schema-generator
The AEO gold — emits ready-to-embed JSON-LD.
Input: `{ pageUrl (req), siteName (req), headline?, description?, image?,
datePublished? (ISO), authorName?, organizationName?, logo?, faq?: [{q,a}],
type?: "article"|"faq"|"both" (default both) }`.
Output: blocksText (ready-to-embed JSON-LD), blockCount, types
[Article, Organization, FAQPage, BreadcrumbList], faqQuestionCount.

### POST /api/geo/internal-links
Input: `{ pages: [{ url (req), title (req), content? }], minScore?, maxPerPage? }`
(at least 2 pages). Output: suggestions[{fromUrl,toUrl,toTitle,reason,anchorText,
score}], totalPairs, orphanedPages. Scoring uses the **overlap coefficient**
(overlap / min cardinality), NOT Jaccard — Jaccard over phrase-extracted sets
inflates the union and collapses clearly-related short pages below any threshold.

### POST /api/geo/evaluation-prompt
The key GEO endpoint. Returns a system + user prompt your **own** agent feeds to
its LLM (no LLM runs on the server).
Input: `{ content, targetQuery, includeSignals? }`.
Output: systemPrompt, userPrompt, tokensEstimate, expectedOutputSchema
(citationLikelihood + 6 dimensions + verdict cite-ready|needs-work|not-citable),
algorithmicSignals (precomputed entity-density, answer-structure, quotability,
eeat).

## MCP proxy

`mcp/server.py` (stdio, FastMCP v1). 11 tools mapping 1:1 to endpoints above.
Calls the deployed API over HTTP — single source of truth, no reimplementation.
Env: `SEO_API_KEY` (required), `SEO_API_URL` (optional, defaults to the live URL).