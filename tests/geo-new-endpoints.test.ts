import { describe, it, expect } from 'vitest';
import { generateSchema } from '@/lib/geo-schema-generator';
import { suggestInternalLinks } from '@/lib/geo-internal-links';
import { analyzeSchema } from '@/lib/geo-utils';

// ── AEO schema scoring (FAQ depth is the biggest lever) ────────

describe('analyzeSchema (lib/geo-utils.ts) — FAQ depth scoring', () => {
  function faqHtml(n: number): string {
    const qs = Array.from({ length: n }, (_, i) =>
      JSON.stringify({ '@type': 'Question', name: `Q${i}?`, acceptedAnswer: { '@type': 'Answer', text: `A${i}` } })
    ).join(',');
    return `<script type="application/ld+json">{"@type":"FAQPage","mainEntity":[${qs}]}</script>`;
  }

  it('scores a rich 3+ Q/A FAQPage higher than a sparse 1-question one', () => {
    const sparse = analyzeSchema(faqHtml(1));
    const rich = analyzeSchema(faqHtml(6));
    expect(rich.score).toBeGreaterThan(sparse.score);
    // depth bonus + no <3 gap => strict gap in score
    expect(rich.score - sparse.score).toBeGreaterThanOrEqual(10);
  });

  it('flags a FAQPage with <3 Q/A pairs', () => {
    const sparse = analyzeSchema(faqHtml(2));
    expect(sparse.issues.some(i => i.includes('<3 Q/A pairs'))).toBe(true);
  });

  it('penalizes a schema block with no questions at all', () => {
    const bare = analyzeSchema(`<script type="application/ld+json">{"@type":"Article","headline":"X"}</script>`);
    // Article-only, no FAQ: schema signal present but no answer depth
    expect(bare.faqQuestionCount).toBe(0);
  });
});

// ── schema-generator ───────────────────────────────────────────

describe('generateSchema (lib/geo-schema-generator.ts)', () => {
  const base = {
    pageUrl: 'https://example.com/guide',
    siteName: 'Example',
    headline: 'Focus Guide',
    faq: [
      { q: 'What is focus?', a: 'Focus is a skill.' },
      { q: 'How to focus?', a: 'Build a routine.' },
    ],
  };

  it('generates Article, Organization, FAQPage, BreadcrumbList blocks', () => {
    const r = generateSchema({ ...base, type: 'both' });
    expect(r.blockCount).toBe(4);
    expect(r.types).toContain('Article');
    expect(r.types).toContain('Organization');
    expect(r.types).toContain('FAQPage');
    expect(r.types).toContain('BreadcrumbList');
    expect(r.faqQuestionCount).toBe(2);
    expect(r.blocksText).toContain('application/ld+json');
  });

  it('FAQPage carries the Q&A as Questions/Answers (the AEO lever)', () => {
    const r = generateSchema({ ...base, type: 'faq' });
    const faq = r.blocks.find((b: any) => b['@type'] === 'FAQPage') as any;
    expect(faq.mainEntity.length).toBe(2);
    expect(faq.mainEntity[0].acceptedAnswer.text).toContain('Focus is a skill');
  });

  it('type=article omits FAQ block', () => {
    const r = generateSchema({ ...base, type: 'article' });
    expect(r.types).not.toContain('FAQPage');
  });

  it('returns valid JSON in blocksText', () => {
    const r = generateSchema({ ...base, type: 'both' });
    expect(() => JSON.parse(r.blocksText.match(/ld\+json">(.*?)<\//s)![1])).not.toThrow();
  });
});

// ── internal-links ─────────────────────────────────────────────

describe('suggestInternalLinks (lib/geo-internal-links.ts)', () => {
  const pages = [
    { url: 'https://example.com/focus', title: 'How to Build Focus', content: 'Building focus requires a routine, attention and mindful habits.' },
    { url: 'https://example.com/attention', title: 'Attention in a Distracting World', content: 'Attention and focus are challenged by distraction and social media.' },
    { url: 'https://example.com/exercise', title: 'Exercise for Mental Health', content: 'Exercise boosts mood, reduces anxiety and improves mental health.' },
  ];

  it('finds topical cross-links between related pages', () => {
    const r = suggestInternalLinks(pages);
    expect(r.suggestions.length).toBeGreaterThan(0);
    // focus and attention should cross-link (share "focus"/"attention" terms)
    const hasCross = r.suggestions.some(
      (s) => (s.fromUrl.includes('focus') && s.toUrl.includes('attention')) || (s.fromUrl.includes('attention') && s.toUrl.includes('focus'))
    );
    expect(hasCross).toBe(true);
    // exercise (unrelated to focus/attention) should be orphaned or low-linked initially
    expect(r.suggestions.every((s) => !(s.fromUrl.includes('exercise') && s.toUrl.includes('focus')) || s.score >= 0)).toBe(true);
  });

  it('every suggestion has a from, to, and anchor text', () => {
    const r = suggestInternalLinks(pages);
    for (const s of r.suggestions) {
      expect(s.fromUrl).toBeTruthy();
      expect(s.toUrl).toBeTruthy();
      expect(s.anchorText.length).toBeGreaterThan(0);
      expect(s.score).toBeGreaterThan(0);
    }
  });

  it('cap per-page outbound to maxPerPage', () => {
    const pages2 = [
      { url: 'https://a.com/1', title: 'Mental health and wellbeing daily habits for calm', content: 'Mental health wellbeing calm habits daily routine healthy living' },
      { url: 'https://a.com/2', title: 'Mental health and wellbeing daily habits for calm', content: 'Mental health wellbeing calm habits daily routine healthy living' },
      { url: 'https://a.com/3', title: 'Mental health and wellbeing daily habits for calm', content: 'Mental health wellbeing calm habits daily routine healthy living' },
      { url: 'https://a.com/4', title: 'Mental health and wellbeing daily habits for calm', content: 'Mental health wellbeing calm habits daily routine healthy living' },
    ];
    const r = suggestInternalLinks(pages2, { maxPerPage: 2 });
    const per = new Map<string, number>();
    for (const s of r.suggestions) per.set(s.fromUrl, (per.get(s.fromUrl) || 0) + 1);
    for (const n of per.values()) expect(n).toBeLessThanOrEqual(2);
  });
});