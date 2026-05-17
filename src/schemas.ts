import { z } from "zod/v4";

export const LimitSchema = z.coerce.number().int().min(1).max(50).default(10);

const CountryCodeSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{2}$/u, "country must be an ISO 3166-1 alpha-2 storefront code.")
  .transform((value) => value.toUpperCase());
const LanguageSchema = z
  .string()
  .trim()
  .regex(/^[a-z]{2}_[a-z]{2}$/iu, "lang must look like en_us or ja_jp.")
  .transform((value) => value.toLowerCase());

export const ExplicitSchema = z.enum(["Yes", "No"]).default("No");
export const RssFeedKindSchema = z.enum(["top-free", "top-paid"]).default("top-free");

export const SearchInputSchema = z.object({
  query: z.string().trim().min(1).describe("App Store search query."),
  country: CountryCodeSchema.default("US").describe("Two-letter App Store storefront country."),
  lang: LanguageSchema.default("en_us").describe("Response language hint such as en_us or ja_jp."),
  explicit: ExplicitSchema.describe("Whether Apple may include explicit results."),
  limit: LimitSchema.describe("Maximum number of app results to return."),
});

export const ListInputSchema = z.object({
  kind: RssFeedKindSchema.describe("App Store RSS chart feed to retrieve."),
  country: CountryCodeSchema.default("US").describe("Two-letter App Store storefront country."),
  cursor: z.string().trim().min(1).optional().describe("Unused placeholder for common CLI/MCP shape."),
  limit: LimitSchema.describe("Maximum number of chart results to return."),
});

export const GetInputSchema = z.object({
  id: z.string().trim().min(1).describe("App Store app id, app:<id>, or apps.apple.com URL."),
  country: CountryCodeSchema.default("US").describe("Two-letter App Store storefront country."),
});

export const HealthInputSchema = z.object({});
export const ConfigInputSchema = z.object({});

export const SourceItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string().url().optional(),
  text: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const HealthResultSchema = z.object({
  ok: z.boolean(),
  source: z.string(),
  configured: z.boolean(),
  apiBaseUrl: z.string().optional(),
  rssBaseUrl: z.string().optional(),
  hasApiKey: z.boolean(),
  sampleAppId: z.string().optional(),
  sampleAppName: z.string().optional(),
  checkedAt: z.string(),
  note: z.string().optional(),
});

export const ConfigResultSchema = z.object({
  ok: z.boolean(),
  source: z.string(),
  configured: z.boolean(),
  apiBaseUrl: z.string().optional(),
  rssBaseUrl: z.string().optional(),
  hasApiKey: z.boolean(),
  requestTimeoutMs: z.number().int().positive(),
  checkedAt: z.string(),
  note: z.string().optional(),
});

export const SearchResultSchema = z.object({
  source: z.string(),
  query: z.string(),
  country: z.string(),
  items: z.array(SourceItemSchema),
  total: z.number().int().nonnegative().optional(),
  fetchedAt: z.string(),
  note: z.string().optional(),
});

export const ListResultSchema = z.object({
  source: z.string(),
  sourceKind: RssFeedKindSchema,
  country: z.string(),
  feedTitle: z.string().optional(),
  feedUpdated: z.string().optional(),
  items: z.array(SourceItemSchema),
  nextCursor: z.string().optional(),
  warnings: z.array(z.string()).optional(),
  fetchedAt: z.string(),
  note: z.string().optional(),
});

export const GetResultSchema = z.object({
  source: z.string(),
  item: SourceItemSchema.nullable(),
  fetchedAt: z.string(),
  note: z.string().optional(),
});

export const ItunesAppSchema = z.record(z.string(), z.unknown());

export const ItunesSearchResponseSchema = z
  .object({
    resultCount: z.number().int().nonnegative().optional(),
    results: z.array(ItunesAppSchema).default([]),
  })
  .passthrough();

export const RssAppResultSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    artistName: z.string().optional(),
    releaseDate: z.string().optional(),
    kind: z.string().optional(),
    artworkUrl100: z.string().optional(),
    genres: z.array(z.record(z.string(), z.unknown())).default([]),
    url: z.string().optional(),
  })
  .passthrough();

export const RssFeedResponseSchema = z
  .object({
    feed: z
      .object({
        title: z.string().optional(),
        country: z.string().optional(),
        updated: z.string().optional(),
        results: z.array(RssAppResultSchema).default([]),
      })
      .passthrough(),
  })
  .passthrough();

export type SearchInput = z.infer<typeof SearchInputSchema>;
export type ListInput = z.infer<typeof ListInputSchema>;
export type GetInput = z.infer<typeof GetInputSchema>;
export type SourceItem = z.infer<typeof SourceItemSchema>;
export type HealthResult = z.infer<typeof HealthResultSchema>;
export type ConfigResult = z.infer<typeof ConfigResultSchema>;
export type SearchResult = z.infer<typeof SearchResultSchema>;
export type ListResult = z.infer<typeof ListResultSchema>;
export type GetResult = z.infer<typeof GetResultSchema>;
export type ItunesApp = z.infer<typeof ItunesAppSchema>;
export type RssAppResult = z.infer<typeof RssAppResultSchema>;
