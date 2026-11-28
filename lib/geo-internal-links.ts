// ─────────────────────────────────────────────────────────────
//  lib/geo-internal-links.ts  —  Internal-linking suggestions
//  Finds topical cross-link opportunities between a set of pages
//  by keyword/topic overlap. Pure computation (tokenize + Jaccard +
//  keyword match). Automates the interlink pass.
// ─────────────────────────────────────────────────────────────

export interface PageInput {
  url: string;
  title: string;
  content?: string;
}

export interface LinkSuggestion {
  fromUrl: string;
  toUrl: string;
  toTitle: string;
  reason: string;           // matched topic terms
  anchorText: string;       // suggested anchor (the matched topic phrase)
  score: number;            // 0-100 topical closeness
}

export interface InternalLinksResult {
  suggestions: LinkSuggestion[];
  totalPairs: number;
  topClusters: string[];    // most-shared topic terms
  orphanedPages: string[];  // pages with no incoming suggestion
}

const STOP = new Set([
  'the','a','an','and','or','but','in','on','at','to','for','of','with','by','from',
  'up','about','into','through','is','are','was','were','be','been','being','have','has',
  'had','do','does','did','will','would','should','can','could','may','might','it','its',
  'this','that','these','those','i','we','you','he','she','they','their','our','your',
  'my','me','us','what','why','how','when','where','who','about','over','under','than',
  'then','so','if','as','not','no','more','most','also','really','very','just',
]);

function tokenize(text: string): string[] {
  return (text || '').toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 2 && !STOP.has(t));
}

function phraseSet(text: string): string[] {
  // extract 2-3 word topic phrases as well as single terms
  const toks = tokenize(text);
  const out = new Set(toks);
  for (let i = 0; i < toks.length - 1; i++) {
    out.add(`${toks[i]} ${toks[i + 1]}`);
    if (i < toks.length - 2) out.add(`${toks[i]} ${toks[i + 1]} ${toks[i + 2]}`);
  }
  return Array.from(out);
}

export function suggestInternalLinks(
  pages: PageInput[],
  opts: { minScore?: number; maxPerPage?: number } = {}
): InternalLinksResult {
  const minScore = opts.minScore ?? 5;
  const maxPerPage = opts.maxPerPage ?? 5;

  const sets = pages.map((p) => ({ p, terms: new Set(phraseSet(p.title + ' ' + (p.content || ''))) }));
  const suggestions: LinkSuggestion[] = [];
  const termFreq: Record<string, number> = {};
  const incoming: Record<string, number> = {};

  for (const { p, terms } of sets) {
    for (const t of Array.from(terms)) termFreq[t] = (termFreq[t] || 0) + 1;
  }
  const topTerms = Object.entries(termFreq)
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([t]) => t);

  for (let i = 0; i < sets.length; i++) {
    for (let j = 0; j < sets.length; j++) {
      if (i === j) continue;
      const a = sets[i];
      const b = sets[j];
      const overlap = Array.from(a.terms).filter((t) => b.terms.has(t));
      if (overlap.length === 0) continue;

      // Overlap coefficient (standard similarity): share of the SMALLER page's
      // topic vocabulary present in the other. Jaccard (overlap/union) is wrong
      // here — 2-3 word phrase extraction inflates the union, collapsing scores
      // for even clearly-related short pages. Overlap/min(|A|,|B|) keeps the
      // score as the fraction of a page's own topics that the other extends.
      const smaller = Math.min(a.terms.size, b.terms.size) || 1;
      const score = Math.round((overlap.length / smaller) * 100);

      if (score >= minScore) {
        const anchor = overlap[0];
        suggestions.push({
          fromUrl: a.p.url,
          toUrl: b.p.url,
          toTitle: b.p.title,
          reason: `Shares topic terms: ${overlap.slice(0, 4).join(', ')}`,
          anchorText: anchor,
          score,
        });
        incoming[b.p.url] = (incoming[b.p.url] || 0) + 1;
      }
    }
  }

  // Dedupe: keep highest score per (from, to)
  const best = new Map<string, LinkSuggestion>();
  for (const s of suggestions) {
    const key = `${s.fromUrl}->${s.toUrl}`;
    const cur = best.get(key);
    if (!cur || s.score > cur.score) best.set(key, s);
  }
  const deduped = Array.from(best.values()).sort((a, b) => b.score - a.score);

  // Cap per-page outbound
  const perFrom: Record<string, number> = {};
  const capped = deduped.filter((s) => {
    const n = perFrom[s.fromUrl] || 0;
    if (n >= maxPerPage) return false;
    perFrom[s.fromUrl] = n + 1;
    return true;
  });

  const allUrls = new Set(pages.map((p) => p.url));
  const orphaned = pages
    .filter((p) => (incoming[p.url] || 0) === 0)
    .map((p) => p.url);

  return {
    suggestions: capped,
    totalPairs: deduped.length,
    topClusters: topTerms,
    orphanedPages: orphaned,
  };
}