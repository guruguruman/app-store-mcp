# app-store-mcp

Thin CLI and MCP wrapper for public App Store metadata.

This project is intentionally small: `src/client.ts` owns Apple endpoint access,
while the CLI and MCP server share the same client and tool modules.

## Scope

- Uses Apple's public iTunes Search API for app `search` and `get`.
- Uses Apple's RSS Feed Generator for `top-free` and `top-paid` app charts.
- Requires no API key.
- Does not scrape App Store HTML, fetch reviews, access App Store Connect private
  data, or modify apps.

Official docs:

- [iTunes Search API overview](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/)
- [iTunes Search API constructing searches](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/Searching.html)
- [Apple RSS Feed Generator](https://rss.marketingtools.apple.com/)

## Setup

```bash
bun install
cp .env.example .env
bun run check
bun run test
```

Optional `.env`:

```bash
APP_STORE_API_BASE_URL=https://itunes.apple.com/
APP_STORE_RSS_BASE_URL=https://rss.marketingtools.apple.com/api/v2/
APP_STORE_USER_AGENT=app-store-mcp/0.1.0
APP_STORE_REQUEST_TIMEOUT_MS=15000
```

## CLI

```bash
bun run cli -- config
bun run cli -- health
bun run cli -- search --query "rss reader" --country US --limit 10
bun run cli -- list --kind top-free --country US --limit 10
bun run cli -- list --kind top-paid --country JP --limit 10
bun run cli -- get --id app:1480640210 --country US
bun run cli -- get --id https://apps.apple.com/us/app/netnewswire-rss-reader/id1480640210
```

CLI output is JSON on stdout. Diagnostics and errors go to stderr.

## MCP

Local stdio transport:

```bash
bun run mcp:stdio
```

Streamable HTTP transport for local/remote testing:

```bash
PORT=3000 bun run mcp:http
```

The server binds to loopback by default. Container deployments must set an
explicit hostname boundary:

```bash
HOST=0.0.0.0 MCP_ALLOWED_HOSTS=owner PORT=3000 bun run mcp:http
```

Runtime probes are available at `GET /health/live` and `GET /health/ready`.
`ready` checks the local MCP transport/catalog contract and deliberately does
not spend an upstream Apple request; upstream reachability remains the `health`
tool/canary responsibility.

## Container image

The Dockerfile uses a digest-pinned Bun Alpine base, installs production
dependencies only, runs as the image's non-root `bun` user, and is intended for
Linux amd64 builds:

```bash
docker buildx build --platform linux/amd64 --load -t app-store-mcp:local .
docker run --rm --read-only --tmpfs /tmp:rw,noexec,nosuid,size=16m \
  -e MCP_ALLOWED_HOSTS=localhost,127.0.0.1 \
  -p 127.0.0.1:3000:3000 app-store-mcp:local
```

Edo deployment is owned by `private-mcp-gateway-ops`; the owner container does
not publish a host port there.

Inspector:

```bash
bun run inspect
```

## Tools

- `config`: inspect local wrapper settings without upstream calls.
- `health`: tiny lookup request against Apple's public metadata endpoint.
- `search`: search public App Store app metadata.
- `list`: list top-free or top-paid apps for one storefront.
- `get`: fetch one public app by numeric id, `app:<id>`, or App Store URL.

## Testing

```bash
bun run check
bun run test
```

Mock tests cover request construction, normalization, validation, and MCP server
creation. Live smoke needs no credentials, but should stay tiny and use official
JSON endpoints only.
