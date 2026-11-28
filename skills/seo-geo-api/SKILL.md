---
name: seo-geo-api
description: "Deploy, secure, and extend seo-geo-api and its MCP proxy."
version: 0.1.0
author: Joerg Peetz (JPeetz), Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [seo, geo, aeo, api, mcp, content-optimization]
    related_skills: [seo-geo-content-optimization]
---

# SEO-GEO-API Skill

Operate the **`jptechnologies/seo-geo-api`** REST API and its optional MCP proxy:
deploy the Next.js Vercel app, administer API-key auth, and expose every scoring
endpoint to an AI agent as callable MCP tools. The endpoint semantics themselves
live in this skill's `references/api.md`; content-strategy decisions belong to
`seo-geo-content-optimization`.

## When to Use

- Deploying or redeploying the `seo-geo-api` server to Vercel.
- Generating or rotating an API key and registering its **hash** on the platform.
- Registering `mcp/server.py` as an MCP server for an agent (Hermes, Claude, Codex).
- Calling a specific SEO / GEO / AEO endpoint and needing its exact input/output.
- Verifying the live deployment is healthy and auth-gated.
- Don't use for: strategy advice on which GEO signals matter for a given audience.
  That is `seo-geo-content-optimization`.

## Prerequisites

- Repo cloned: `git clone https://github.com/jptechnologies/seo-geo-api.git`
- Node + npm (or the Vercel CLI) for the Next.js app.
- A Python 3.11+ venv for the MCP proxy (`mcp/`): `mcp` (v1, NOT v2 — FastMCP was
  renamed `MCPServer` in 2.x) and `httpx`.
- An operator-generated **API key**. The repo ships with **none** — you supply one.

## Authentication model (read this first)

The server does **not** store or accept a plaintext key. It validates a request key
by comparing its **SHA-256 hash** (timing-safe) against the allowed hashes in the
`SEO_API_KEYS_SHA256` env var (comma-separated hex). So:

1. Generate a strong key: `openssl rand -hex 24` (keep the raw value).
2. Register only its hash on the host:
   `echo -n '<key>' | shasum -a 256 | awk '{print $1}'` → set `SEO_API_KEYS_SHA256`.
3. Call the API with the **raw** key in `X-API-Key` or `Authorization: Bearer`.

Result: a leaked env file exposes only hashes, never a usable key. Unknown/missing
keys get a generic 401 (no format hints).

## How to Run

### Deploy the API (Vercel)

```bash
cd seo-geo-api
npm install
npx vercel --prod                # needs SEO_API_KEYS_SHA256 env set on the project
```

Env changes only apply to **new** deployments — after adding/rotating the key
hash, redeploy before testing.

### Register the MCP proxy (Hermes example)

```yaml
# ~/.hermes/config.yaml -> mcp_servers
seo-api:
  command: /abs/path/seo-geo-api/mcp/.venv/bin/python
  args:
    - /abs/path/seo-geo-api/mcp/server.py
  env:
    SEO_API_KEY: <your-raw-key>
```

The stdio server calls the **deployed** API over HTTP (single source of truth —
no scoring is reimplemented, so no drift). It inherits the parent env, but the
server's own `env:` block is the reliable way to inject `SEO_API_KEY`.

## Quick Reference

- Auth headers: `X-API-Key: <key>` or `Authorization: Bearer <key>`.
- Env vars: `SEO_API_KEYS_SHA256` (server), `SEO_API_URL` + `SEO_API_KEY` (MCP proxy).
- MCP server: `mcp/server.py` (stdio), venv at `mcp/.venv`, deps `mcp<2.0`, `httpx`.
- 11 MCP tools: `seo_keyword_density`, `seo_readability`, `seo_meta_check`,
  `geo_entity_density`, `geo_answer_structure`, `geo_quotability`,
  `geo_eeat_signals`, `geo_aeo_audit`, `geo_citability`, `geo_schema_generator`,
  `geo_internal_links`.
- 15 REST endpoints (6 SEO + 9 GEO/AEO): see `references/api.md`.

## Procedure

1. **Deploy** — push `main`; `npx vercel --prod`. Completion: the new production
   URL returns 200 on `/`.
2. **Set/rotate a key** — generate, register hash in `SEO_API_KEYS_SHA256`,
   redeploy. Completion: live POST with a correct key → 200; a wrong key → 401.
3. **Install the MCP venv** — `cd mcp && python3 -m venv .venv && .venv/bin/pip
   install -r requirements.txt`. Completion: `import mcp.server.fastmcp` succeeds
   (if it raises "FastMCP renamed to MCPServer", pin `mcp<2.0`).
4. **Register the server** — add the `seo-api` entry under `mcp_servers` with the
   python + `server.py` path + `env.SEO_API_KEY`. Completion: `hermes mcp list`
   shows `seo-api ... ✓ enabled` and the agent's tool catalog includes the tools
   (new session).
5. **Verify end-to-end** — drive `mcp/server.py` over stdio: initialize, list
   tools, call `seo_readability`. Completion: an HTTP POST to the API appears in
   stderr and the tool returns data, proving env key propagation + live auth.

## Pitfalls

- **Hitting 404 on an endpoint = un-deployed code**, not a dead host. The two
  scenario runs only on the *deployed* build; if a route 404s, redeploy.
- **All endpoints return 401 for everyone** if `SEO_API_KEYS_SHA256` is unset —
  `allowedHashes()` is empty, so no key matches. Check `vercel env ls` first.
- **`mcp` v2 breaks the proxy.** It renamed `FastMCP`→`MCPServer`. Must pin `mcp<2.0`.
- **PYTHONPATH pollution** breaks a fresh venv (it import-pulls the host env's
  site-packages). Create/run the venv with `env -u PYTHONPATH` on this Mac profile.
- **Config-write tools refuse `~/.hermes/config.yaml`** (security guard). The
  operator edits it directly, or the agent does a file write with explicit approval.
- **New MCP tools don't appear in the current session's catalog** (the tool catalog
  is loaded at session start). They show up in the next session / gateway restart.
- **Verifying auth returns 401 for BOTH a real and fake key** when the hash hasn't
  been set yet — that's the unset-env case, not proof the key is wrong.

## Verification

- Repo renamed check: `gh repo view` → `seo-geo-api`.
- Deploy: `curl -s -o /dev/null -w '%{http_code}' https://<host>/` → 200.
- Auth: correct key → 200, wrong key → 401 on any `/api/...` route.
- MCP registered: `hermes mcp list` → `seo-api ✓ enabled`.
- No key in repo: `git grep -nE 'sk-live-[0-9a-f]{8,}'` → empty.