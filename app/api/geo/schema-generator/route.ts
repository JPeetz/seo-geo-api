import { NextRequest, NextResponse } from 'next/server';
import { generateSchema } from '@/lib/geo-schema-generator';
import { apiHandler, ApiError, corsHeaders } from '@/lib/api-handler';

/**
 * POST /api/geo/schema-generator
 * Generate ready-to-embed JSON-LD schema (Article + FAQPage + Organization +
 * BreadcrumbList) from content metadata. The AEO gold: FAQPage with multiple
 * Q/A pairs is the strongest citation lever.
 *
 * Input:
 *   { pageUrl, siteName, headline?, description?, image?, datePublished?,
 *     authorName?, organizationName?, logo?, faq?: [{q,a}], type? }
 */
export async function POST(req: NextRequest) {
  return apiHandler(req, async ({ json }) => {
    const body = await json();
    const { pageUrl, siteName } = body;
    if (!pageUrl || typeof pageUrl !== 'string') throw new ApiError(400, '`pageUrl` (string) is required');
    if (!siteName || typeof siteName !== 'string') throw new ApiError(400, '`siteName` (string) is required');
    const result = generateSchema({ ...body, pageUrl, siteName });
    return { success: true, data: { ...result, blocksText: result.blocksText, blockCount: result.blockCount, types: result.types, faqQuestionCount: result.faqQuestionCount } };
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}