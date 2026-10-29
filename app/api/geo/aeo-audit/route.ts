import { NextRequest, NextResponse } from 'next/server';
import { buildAEOScore } from '@/lib/geo-utils';
import { apiHandler, ApiError, corsHeaders } from '@/lib/api-handler';

export async function POST(req: NextRequest) {
  return apiHandler(req, async ({ json }) => {
    const { content } = await json();
    if (!content || typeof content !== 'string') {
      throw new ApiError(400, '`content` (string) is required');
    }
    return { success: true, data: buildAEOScore(content) };
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() });
}