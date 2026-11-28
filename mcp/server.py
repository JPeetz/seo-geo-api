#!/usr/bin/env python3
"""
seo-api-mcp — MCP server exposing the Live SEO-API (JPeetz/SEO-API) to AI agents.

This is a PROXY: it calls the deployed SEO-API over HTTP and returns the real
scoring results. It does NOT reimplement the scoring (no drift, single source
of truth). Configure the target + auth via env:

  SEO_API_URL  (default https://seo-api-nu.vercel.app)
  SEO_API_KEY  (required — the same key that authenticates to the SEO-API)

Run as a stdio MCP server (spawned by the agent client):
  .venv/bin/python server.py
"""

import os
import httpx

BASE = os.environ.get("SEO_API_URL", "https://seo-api-nu.vercel.app").rstrip("/")
KEY = os.environ.get("SEO_API_KEY", "")
HEADERS = {"X-API-Key": KEY, "Content-Type": "application/json"}

from mcp.server.fastmcp import FastMCP

mcp = FastMCP("seo-api", instructions=(
    "Proxy tools that run the live JPeetz/SEO-API scoring engine for SEO and "
    "GEO (Generative Engine Optimization). Each call returns structured scores "
    "for the content you supply. Use them to audit drafts before publishing."
))


def _call(path: str, payload: dict) -> dict:
    """POST to the SEO-API and return the `data` object (or raise)."""
    if not KEY:
        raise ValueError("SEO_API_KEY env not set — MCP cannot authenticate to SEO-API")
    with httpx.Client(timeout=60) as client:
        r = client.post(f"{BASE}{path}", json=payload, headers=HEADERS)
        if r.status_code in (401, 403):
            raise PermissionError(f"SEO-API auth failed ({r.status_code}): check SEO_API_KEY")
        if r.status_code == 429:
            raise RuntimeError("SEO-API rate limit hit — retry in about a minute")
        if r.status_code == 400:
            raise ValueError(f"SEO-API 400: {r.text[:200]}")
        r.raise_for_status()
        body = r.json()
        if not body.get("success"):
            raise ValueError(body.get("error", "unknown SEO-API error"))
        return body.get("data", body)


# ── SEO tools ────────────────────────────────────────────────────

@mcp.tool()
def seo_keyword_density(content: str, keyword: str = "") -> str:
    """Keyword frequency + density scoring. content: article body. keyword: option al target. Returns density %, rating."""
    return str(_call("/api/seo/keyword-density", {"content": content, "keyword": keyword}))


@mcp.tool()
def seo_readability(content: str) -> str:
    """Flesch readability score + grade level for a body of text."""
    return str(_call("/api/seo/readability", {"content": content}))


@mcp.tool()
def seo_meta_check(title: str, description: str, keyword: str = "") -> str:
    """Validate title + meta description lengths and keyword placement; returns issues + score."""
    return str(_call("/api/seo/meta-check", {"title": title, "description": description, "keyword": keyword}))


# ── GEO tools ────────────────────────────────────────────────────

@mcp.tool()
def geo_entity_density(content: str) -> str:
    """AI-citation signal: named entities, statistics, fact/citation markers, dates per 100 words + score."""
    return str(_call("/api/geo/entity-density", {"content": content}))


@mcp.tool()
def geo_answer_structure(content: str) -> str:
    """Detect Q&A, definitions, step patterns, direct answers — structural signals AI engines extract."""
    return str(_call("/api/geo/answer-structure", {"content": content}))


@mcp.tool()
def geo_quotability(content: str) -> str:
    """Per-sentence citation-worthiness scoring; returns composite + top quotable sentences."""
    return str(_call("/api/geo/quotability", {"content": content}))


@mcp.tool()
def geo_eeat_signals(content: str) -> str:
    """Detect Experience, Expertise, Authority, Trust markers (E-E-A-T). Returns per-dimension + composite score."""
    return str(_call("/api/geo/eeat-signals", {"content": content}))


@mcp.tool()
def geo_aeo_audit(content: str) -> str:
    """Answer-Engine Optimization: schema presence, Q/A pairing, direct-answer block. Composite AEO score 0-100."""
    return str(_call("/api/geo/aeo-audit", {"content": content}))


@mcp.tool()
def geo_citability(content: str) -> str:
    """Block-level AI citability: per-passage answer-block quality, self-containment, statistical density. Grades A-F."""
    return str(_call("/api/geo/citability", {"content": content}))


@mcp.tool()
def geo_schema_generator(page_url: str, site_name: str, headline: str = "", description: str = "",
                         image: str = "", date_published: str = "", author_name: str = "",
                         organization_name: str = "", logo: str = "",
                         faq: list = [], type_: str = "both") -> str:
    """Generate ready-to-embed JSON-LD schema (Article + FAQPage + Organization +
    BreadcrumbList) from page metadata. The FAQPage with multiple Q/A pairs is the
    strongest AEO citation lever. faq: list of {q, a}. type_: 'article'|'faq'|'both'."""
    return str(_call("/api/geo/schema-generator", {
        "pageUrl": page_url, "siteName": site_name, "headline": headline,
        "description": description, "image": image, "datePublished": date_published,
        "authorName": author_name, "organizationName": organization_name, "logo": logo,
        "faq": faq, "type": type_,
    }))


@mcp.tool()
def geo_internal_links(pages: list, min_score: int = 5, max_per_page: int = 5) -> str:
    """Topical internal-cross-link suggestions across a page set. pages: list of
    {url, title, content?}. Returns scored link suggestions + orphaned pages."""
    return str(_call("/api/geo/internal-links", {
        "pages": pages, "minScore": min_score, "maxPerPage": max_per_page,
    }))


if __name__ == "__main__":
    import sys
    if not KEY:
        print("WARNING: SEO_API_KEY not set — running but all tool calls will fail auth.", file=sys.stderr)
    mcp.run(transport="stdio")