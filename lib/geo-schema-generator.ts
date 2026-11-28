// ─────────────────────────────────────────────────────────────
//  lib/geo-schema-generator.ts  —  JSON-LD schema generation
//  Pure computation. No LLM. Returns ready-to-embed schema blocks.
//  Mirrors the AEO gold from the site work: FAQPage + Article +
//  Organization + BreadcrumbList in one request.
// ─────────────────────────────────────────────────────────────

export interface FaqInput {
  q: string;
  a: string;
}

export interface SchemaGenerateInput {
  pageUrl: string;
  siteName: string;
  headline?: string;
  description?: string;
  image?: string;
  datePublished?: string;
  authorName?: string;
  organizationName?: string;
  logo?: string;
  faq?: FaqInput[];
  type?: 'article' | 'faq' | 'both';
}

export interface SchemaGenerateResult {
  blocks: object[];
  blocksText: string;   // ready-to-paste <script type="application/ld+json">...</script>
  blockCount: number;
  types: string[];
  faqQuestionCount: number;
}

function ld(type: string, body: object): object {
  return { '@context': 'https://schema.org', '@type': type, ...body };
}

export function generateSchema(input: SchemaGenerateInput): SchemaGenerateResult {
  const blocks: object[] = [];
  const types: string[] = [];
  const mode = input.type || 'both';

  // Organization (site-wide entity)
  const orgName = input.organizationName || input.siteName;
  blocks.push(ld('Organization', {
    name: orgName,
    url: input.pageUrl,
    ...(input.logo ? { logo: input.logo } : {}),
  }));
  types.push('Organization');

  // Article / BlogPosting
  if (mode === 'article' || mode === 'both') {
    blocks.push(ld('Article', {
      headline: input.headline || input.siteName,
      description: input.description || '',
      image: input.image,
      datePublished: input.datePublished,
      dateModified: input.datePublished,
      mainEntityOfPage: { '@type': 'WebPage', '@id': input.pageUrl },
      author: input.authorName ? { '@type': 'Person', name: input.authorName } : { '@type': 'Organization', name: orgName },
      publisher: { '@type': 'Organization', name: orgName, ...(input.logo ? { logo: { '@type': 'ImageObject', url: input.logo } } : {}) },
    }));
    types.push('Article');
  }

  // FAQPage — the biggest AEO lever
  let faqQuestionCount = 0;
  if ((mode === 'faq' || mode === 'both') && Array.isArray(input.faq) && input.faq.length > 0) {
    const mainEntity = input.faq.map((f) => {
      faqQuestionCount++;
      return {
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      };
    });
    blocks.push(ld('FAQPage', { mainEntity }));
    types.push('FAQPage');
  }

  // BreadcrumbList (simple root -> current page)
  if (mode === 'both' || mode === 'article') {
    blocks.push(ld('BreadcrumbList', {
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: new URL(input.pageUrl).origin },
        { '@type': 'ListItem', position: 2, name: input.headline || input.siteName, item: input.pageUrl },
      ],
    }));
    types.push('BreadcrumbList');
  }

  // Keep block types ordered/deduplicated
  const uniqueTypes = Array.from(new Set(types));
  const blocksText = blocks
    .map((b) => '<script type="application/ld+json">' + JSON.stringify(b) + '</script>')
    .join('\n');

  return { blocks, blocksText, blockCount: blocks.length, types: uniqueTypes, faqQuestionCount };
}