import { NextRequest, NextResponse } from 'next/server';
import { suggestInternalLinks } from '@/lib/geo-internal-links';
import { apiHandler, ApiError, corsHeaders } from '@/lib/api-handler';

/**
 * POST /api/geo/internal-links
 * Find topical cross-linking opportunities between a set of pages (by keyword
 * overlap). Automates the internal-link pass.
 *
 * Input:
 *   { pages: [{url, title, content?}], minScore?, maxPerPage? }
 */
export async function POST(req: NextRequest) {
  return apiHandler(req, async ({ json }) => {
    const body = await json();
    const pages = body?.pages;
    if (!Array.isArray(pages) || pages.length < 2) {
      throw new ApiError(400, '`pages` (array of {url,title,content?}) with at least 2 entries is required');
    }
    for (const p of pages) {
      if (!p?.url || !p?.title) throw new ApiError(400, 'each page needs `url` + `title`');
    }
    const result = suggestInternalLinks(pages, { minScore: body?.minScore, maxPerPage: body?.maxPerPage });
    return { success: true, data: result };
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}