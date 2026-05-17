import { afterEach, describe, expect, test } from "bun:test";
import { AppStoreClient } from "../src/client.js";
import { createServer } from "../src/mcp/server.js";
import { ListInputSchema } from "../src/schemas.js";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("AppStoreClient", () => {
  test("reports local config without requiring credentials or upstream calls", () => {
    const client = new AppStoreClient({ requestTimeoutMs: 1234 });
    expect(client.configStatus()).toMatchObject({
      ok: true,
      source: "app-store",
      configured: true,
      hasApiKey: false,
      requestTimeoutMs: 1234,
    });
  });

  test("health uses a tiny lookup request", async () => {
    const requests: RequestRecord[] = [];
    mockFetch((url, init) => {
      requests.push(recordRequest(url, init));
      return jsonResponse(searchEnvelope([itunesApp({ trackId: 6448311069, trackName: "ChatGPT" })]));
    });

    const client = new AppStoreClient();
    const health = await client.health();

    expect(requests[0]).toMatchObject({
      path: "/lookup",
      id: "6448311069",
      country: "us",
      entity: "software",
    });
    expect(health).toMatchObject({
      ok: true,
      configured: true,
      sampleAppId: "6448311069",
      sampleAppName: "ChatGPT",
    });
  });

  test("searches App Store software through iTunes Search API", async () => {
    const requests: RequestRecord[] = [];
    mockFetch((url, init) => {
      requests.push(recordRequest(url, init));
      return jsonResponse(searchEnvelope([itunesApp({ trackId: 123, trackName: "Notion" })]));
    });

    const client = new AppStoreClient();
    const result = await client.search({
      query: "notion",
      country: "US",
      lang: "en_us",
      explicit: "No",
      limit: 1,
    });

    expect(requests[0]).toMatchObject({
      path: "/search",
      term: "notion",
      country: "us",
      media: "software",
      entity: "software",
      limit: "1",
    });
    expect(result).toMatchObject({
      source: "app-store",
      query: "notion",
      country: "US",
      total: 1,
      items: [{ id: "app:123", title: "Notion" }],
    });
  });

  test("lists top-free apps through Apple RSS Feed Generator", async () => {
    const requests: RequestRecord[] = [];
    mockFetch((url, init) => {
      requests.push(recordRequest(url, init));
      return jsonResponse(
        rssEnvelope({
          title: "Top Free Apps",
          country: "us",
          results: [
            {
              id: "6448311069",
              name: "ChatGPT",
              artistName: "OpenAI OpCo, LLC",
              releaseDate: "2023-05-18",
              artworkUrl100: "https://example.com/icon.png",
              genres: [],
              url: "https://apps.apple.com/us/app/chatgpt/id6448311069",
            },
          ],
        }),
      );
    });

    const client = new AppStoreClient();
    const result = await client.list({ kind: "top-free", country: "US", limit: 10, cursor: undefined });

    expect(requests[0]).toMatchObject({
      path: "/api/v2/us/apps/top-free/10/apps.json",
    });
    expect(result).toMatchObject({
      sourceKind: "top-free",
      country: "US",
      feedTitle: "Top Free Apps",
      items: [{ id: "app:6448311069", title: "ChatGPT", metadata: { rank: 1 } }],
    });
  });

  test("returns a warning instead of pretending RSS feeds support cursors", async () => {
    let calls = 0;
    mockFetch(() => {
      calls += 1;
      return jsonResponse({});
    });

    const client = new AppStoreClient();
    const result = await client.list({ kind: "top-free", country: "US", limit: 10, cursor: "next" });

    expect(calls).toBe(0);
    expect(result).toMatchObject({
      items: [],
      warnings: ["Apple RSS app chart feeds do not support cursor pagination."],
    });
  });

  test("gets an app by App Store URL", async () => {
    const requests: RequestRecord[] = [];
    mockFetch((url, init) => {
      requests.push(recordRequest(url, init));
      return jsonResponse(searchEnvelope([itunesApp({ trackId: 1480640210, trackName: "NetNewsWire" })]));
    });

    const client = new AppStoreClient();
    const result = await client.get({
      id: "https://apps.apple.com/us/app/netnewswire-rss-reader/id1480640210",
      country: "US",
    });

    expect(requests[0]).toMatchObject({
      path: "/lookup",
      id: "1480640210",
      country: "us",
    });
    expect(result).toMatchObject({
      source: "app-store",
      item: { id: "app:1480640210", title: "NetNewsWire" },
    });
  });

  test("gets an app by app-prefixed id", async () => {
    const requests: RequestRecord[] = [];
    mockFetch((url, init) => {
      requests.push(recordRequest(url, init));
      return jsonResponse(searchEnvelope([itunesApp({ trackId: 1480640210, trackName: "NetNewsWire" })]));
    });

    const client = new AppStoreClient();
    await expect(client.get({ id: "app:1480640210", country: "US" })).resolves.toMatchObject({
      item: { id: "app:1480640210" },
    });
    expect(requests[0]).toMatchObject({ id: "1480640210" });
  });

  test("rejects unsupported URLs before calling upstream", async () => {
    let calls = 0;
    mockFetch(() => {
      calls += 1;
      return jsonResponse({});
    });

    const client = new AppStoreClient();
    await expect(client.get({ id: "https://example.com/app/123", country: "US" })).rejects.toThrow(
      "Unsupported App Store URL",
    );
    expect(calls).toBe(0);
  });

  test("validates list feed kinds", () => {
    expect(() => ListInputSchema.parse({ kind: "new-apps", country: "US", limit: 10 })).toThrow("Invalid option");
  });

  test("creates an MCP server", () => {
    expect(createServer()).toBeDefined();
  });

  test("CLI rejects stray positional args", async () => {
    const proc = Bun.spawn(["bun", "run", "src/cli.ts", "search", "notion"], {
      cwd: import.meta.dir.replace(/\/test$/u, ""),
      stdout: "pipe",
      stderr: "pipe",
    });

    const [exitCode, stderr] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
    expect(exitCode).toBe(1);
    expect(stderr).toContain("Unexpected positional argument: notion");
  });
});

interface RequestRecord {
  path: string;
  term: string | null;
  id: string | null;
  country: string | null;
  media: string | null;
  entity: string | null;
  limit: string | null;
}

function mockFetch(handler: (url: string | URL | Request, init?: RequestInit) => Response | Promise<Response>): void {
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) =>
    Promise.resolve(handler(input, init))) as typeof fetch;
}

function recordRequest(url: string | URL | Request, _init?: RequestInit): RequestRecord {
  const parsed = new URL(String(url));
  return {
    path: parsed.pathname,
    term: parsed.searchParams.get("term"),
    id: parsed.searchParams.get("id"),
    country: parsed.searchParams.get("country"),
    media: parsed.searchParams.get("media"),
    entity: parsed.searchParams.get("entity"),
    limit: parsed.searchParams.get("limit"),
  };
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function searchEnvelope(results: Array<Record<string, unknown>>) {
  return {
    resultCount: results.length,
    results,
  };
}

function rssEnvelope(overrides: { title?: string; country?: string; results?: Array<Record<string, unknown>> }) {
  return {
    feed: {
      title: overrides.title ?? "Top Free Apps",
      country: overrides.country ?? "us",
      updated: "Sat, 16 May 2026 07:55:34 +0000",
      results: overrides.results ?? [],
    },
  };
}

function itunesApp(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    trackId: 123,
    trackName: "Example App",
    trackViewUrl: "https://apps.apple.com/us/app/example/id123",
    description: "Example app description",
    bundleId: "com.example.app",
    artistName: "Example Inc.",
    artistId: 456,
    sellerName: "Example Inc.",
    genres: ["Productivity"],
    genreIds: ["6007"],
    primaryGenreName: "Productivity",
    price: 0,
    formattedPrice: "Free",
    currency: "USD",
    version: "1.0.0",
    releaseDate: "2026-01-01T00:00:00Z",
    currentVersionReleaseDate: "2026-05-01T00:00:00Z",
    averageUserRating: 4.7,
    userRatingCount: 100,
    trackContentRating: "4+",
    minimumOsVersion: "17.0",
    artworkUrl100: "https://example.com/icon.png",
    ...overrides,
  };
}
