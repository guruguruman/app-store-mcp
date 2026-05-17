import {
  ItunesSearchResponseSchema,
  RssFeedResponseSchema,
  type ConfigResult,
  type GetInput,
  type GetResult,
  type HealthResult,
  type ItunesApp,
  type ListInput,
  type ListResult,
  type RssAppResult,
  type SearchInput,
  type SearchResult,
  type SourceItem,
} from "./schemas.js";

const DEFAULT_SEARCH_BASE_URL = "https://itunes.apple.com/";
const DEFAULT_RSS_BASE_URL = "https://rss.marketingtools.apple.com/api/v2/";
const HEALTH_APP_ID = "6448311069";

export interface AppStoreClientConfig {
  apiBaseUrl?: string;
  rssBaseUrl?: string;
  userAgent?: string;
  requestTimeoutMs?: number;
}

interface RequestOptions {
  query?: Record<string, string | number | boolean | undefined>;
}

export class AppStoreClient {
  readonly source = "app-store";
  private readonly config: Required<AppStoreClientConfig>;

  constructor(config: AppStoreClientConfig = loadConfigFromEnv()) {
    this.config = {
      apiBaseUrl: config.apiBaseUrl ?? DEFAULT_SEARCH_BASE_URL,
      rssBaseUrl: config.rssBaseUrl ?? DEFAULT_RSS_BASE_URL,
      userAgent: config.userAgent ?? "app-store-mcp/0.1.0",
      requestTimeoutMs: config.requestTimeoutMs ?? 15_000,
    };
  }

  async health(): Promise<HealthResult> {
    const response = await this.requestJson(this.config.apiBaseUrl, "lookup", {
      query: {
        id: HEALTH_APP_ID,
        country: "us",
        entity: "software",
      },
    });
    const parsed = ItunesSearchResponseSchema.parse(response);
    const app = parsed.results[0];

    return {
      ok: true,
      source: this.source,
      configured: true,
      apiBaseUrl: this.config.apiBaseUrl,
      rssBaseUrl: this.config.rssBaseUrl,
      hasApiKey: false,
      sampleAppId: asIdString(app?.trackId),
      sampleAppName: asString(app?.trackName),
      checkedAt: new Date().toISOString(),
    };
  }

  configStatus(): ConfigResult {
    return {
      ok: true,
      source: this.source,
      configured: true,
      apiBaseUrl: this.config.apiBaseUrl,
      rssBaseUrl: this.config.rssBaseUrl,
      hasApiKey: false,
      requestTimeoutMs: this.config.requestTimeoutMs,
      checkedAt: new Date().toISOString(),
      note: "Uses Apple iTunes Search API and Apple RSS Feed Generator. No API key is required.",
    };
  }

  async search(input: SearchInput): Promise<SearchResult> {
    const response = await this.requestJson(this.config.apiBaseUrl, "search", {
      query: {
        term: input.query,
        country: input.country.toLowerCase(),
        media: "software",
        entity: "software",
        limit: input.limit,
        lang: input.lang,
        explicit: input.explicit,
      },
    });
    const parsed = ItunesSearchResponseSchema.parse(response);

    return {
      source: this.source,
      query: input.query,
      country: input.country,
      items: parsed.results.map((app) => normalizeItunesApp(app, { textMode: "snippet" })).filter(isPresent),
      total: parsed.resultCount,
      fetchedAt: new Date().toISOString(),
    };
  }

  async list(input: ListInput): Promise<ListResult> {
    if (input.cursor) {
      return {
        source: this.source,
        sourceKind: input.kind,
        country: input.country,
        items: [],
        warnings: ["Apple RSS app chart feeds do not support cursor pagination."],
        fetchedAt: new Date().toISOString(),
      };
    }

    const response = await this.requestJson(
      this.config.rssBaseUrl,
      `${input.country.toLowerCase()}/apps/${input.kind}/${input.limit}/apps.json`,
    );
    const parsed = RssFeedResponseSchema.parse(response);

    return {
      source: this.source,
      sourceKind: input.kind,
      country: (parsed.feed.country ?? input.country).toUpperCase(),
      feedTitle: parsed.feed.title,
      feedUpdated: parsed.feed.updated,
      items: parsed.feed.results.map((app, index) => normalizeRssApp(app, { rank: index + 1, feedKind: input.kind })),
      fetchedAt: new Date().toISOString(),
    };
  }

  async get(input: GetInput): Promise<GetResult> {
    const appId = parseAppId(input.id);
    const response = await this.requestJson(this.config.apiBaseUrl, "lookup", {
      query: {
        id: appId,
        country: input.country.toLowerCase(),
        entity: "software",
      },
    });
    const parsed = ItunesSearchResponseSchema.parse(response);
    const app = parsed.results[0];

    return {
      source: this.source,
      item: app ? (normalizeItunesApp(app, { textMode: "full" }) ?? null) : null,
      fetchedAt: new Date().toISOString(),
      note: app ? undefined : `No App Store app found for ${appId}.`,
    };
  }

  protected async requestJson(baseUrl: string, path: string, options: RequestOptions = {}): Promise<unknown> {
    const url = new URL(path, baseUrl);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const response = await fetch(url, {
      method: "GET",
      headers: {
        accept: "application/json",
        "user-agent": this.config.userAgent,
      },
      signal: AbortSignal.timeout(this.config.requestTimeoutMs),
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Apple App Store API ${response.status}: ${body.slice(0, 500)}`);
    }

    return response.json();
  }
}

export function loadConfigFromEnv(): AppStoreClientConfig {
  return {
    apiBaseUrl: Bun.env.APP_STORE_API_BASE_URL,
    rssBaseUrl: Bun.env.APP_STORE_RSS_BASE_URL,
    userAgent: Bun.env.APP_STORE_USER_AGENT,
    requestTimeoutMs: parsePositiveInteger(Bun.env.APP_STORE_REQUEST_TIMEOUT_MS, 15_000),
  };
}

function normalizeItunesApp(app: ItunesApp, options: { textMode: "full" | "snippet" }): SourceItem | undefined {
  const trackId = asNumber(app.trackId);
  if (!trackId) return undefined;

  const description = asString(app.description);
  return compactItem({
    id: `app:${trackId}`,
    title: asString(app.trackName) ?? asString(app.trackCensoredName) ?? String(trackId),
    url: validUrl(asString(app.trackViewUrl)),
    text: options.textMode === "full" ? emptyToUndefined(description) : makeSnippet(description),
    metadata: compactRecord({
      kind: "app",
      appId: trackId,
      bundleId: asString(app.bundleId),
      artistName: asString(app.artistName),
      artistId: asNumber(app.artistId),
      sellerName: asString(app.sellerName),
      genres: asStringArray(app.genres),
      genreIds: asStringArray(app.genreIds),
      primaryGenreName: asString(app.primaryGenreName),
      price: asNumber(app.price),
      formattedPrice: asString(app.formattedPrice),
      currency: asString(app.currency),
      version: asString(app.version),
      releaseDate: asString(app.releaseDate),
      currentVersionReleaseDate: asString(app.currentVersionReleaseDate),
      averageUserRating: asNumber(app.averageUserRating),
      userRatingCount: asNumber(app.userRatingCount),
      contentRating: asString(app.trackContentRating) ?? asString(app.contentAdvisoryRating),
      minimumOsVersion: asString(app.minimumOsVersion),
      artworkUrl100: validUrl(asString(app.artworkUrl100)),
      artworkUrl512: validUrl(asString(app.artworkUrl512)),
      sellerUrl: validUrl(asString(app.sellerUrl)),
      releaseNotes: makeSnippet(asString(app.releaseNotes), 700),
    }),
  });
}

function normalizeRssApp(app: RssAppResult, options: { rank: number; feedKind: string }): SourceItem {
  return compactItem({
    id: `app:${app.id}`,
    title: app.name,
    url: validUrl(app.url),
    metadata: compactRecord({
      kind: "app",
      appId: app.id,
      rank: options.rank,
      feedKind: options.feedKind,
      artistName: app.artistName,
      releaseDate: app.releaseDate,
      artworkUrl100: validUrl(app.artworkUrl100),
      genres: app.genres.map((genre) => asString(genre.name)).filter(isPresent),
    }),
  });
}

function parseAppId(input: string): string {
  const trimmed = input.trim();
  const withoutPrefix = trimmed.startsWith("app:") ? trimmed.slice("app:".length).trim() : undefined;
  if (withoutPrefix !== undefined) {
    if (!/^\d+$/u.test(withoutPrefix)) throw new Error("App Store id after app: must be numeric.");
    return withoutPrefix;
  }

  const fromUrl = parseAppStoreUrl(trimmed);
  if (fromUrl) return fromUrl;
  if (looksLikeUrl(trimmed)) throw new Error("Unsupported App Store URL. Use apps.apple.com app URLs or an app id.");
  if (!/^\d+$/u.test(trimmed)) throw new Error("App Store id must be numeric, app:<id>, or an apps.apple.com URL.");
  return trimmed;
}

function parseAppStoreUrl(input: string): string | undefined {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return undefined;
  }

  const host = url.hostname.replace(/^www\./u, "");
  if (host !== "apps.apple.com" && host !== "itunes.apple.com") return undefined;

  const match = url.pathname.match(/\/id(\d+)(?:\/|$)/u);
  return match?.[1];
}

function makeSnippet(value: string | undefined, maxLength = 900): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, maxLength).trim()} ...`;
}

function emptyToUndefined(value: string | undefined): string | undefined {
  return value?.trim() ? value : undefined;
}

function compactItem(item: SourceItem): SourceItem {
  const metadata = item.metadata ? compactRecord(item.metadata) : undefined;
  return Object.fromEntries(
    Object.entries({
      ...item,
      metadata: metadata && Object.keys(metadata).length > 0 ? metadata : undefined,
    }).filter(([, value]) => value !== undefined),
  ) as SourceItem;
}

function compactRecord(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined && value !== null && !isEmptyArray(value)),
  );
}

function isEmptyArray(value: unknown): boolean {
  return Array.isArray(value) && value.length === 0;
}

function validUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return new URL(value).toString();
  } catch {
    return undefined;
  }
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function asIdString(value: unknown): string | undefined {
  const parsed = asNumber(value);
  return parsed === undefined ? undefined : String(parsed);
}

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const values = value.map(asString).filter(isPresent);
  return values.length ? values : undefined;
}

function looksLikeUrl(input: string): boolean {
  try {
    new URL(input);
    return true;
  } catch {
    return false;
  }
}

function isPresent<T>(value: T | undefined): value is T {
  return value !== undefined;
}

function parsePositiveInteger(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}
