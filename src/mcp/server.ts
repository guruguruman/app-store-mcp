import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v4";
import { configTool } from "../tools/config.js";
import { getTool } from "../tools/get.js";
import { healthTool } from "../tools/health.js";
import { listTool } from "../tools/list.js";
import { searchTool } from "../tools/search.js";
import {
  GetInputSchema,
  GetResultSchema,
  ConfigResultSchema,
  HealthResultSchema,
  ListInputSchema,
  ListResultSchema,
  SearchInputSchema,
  SearchResultSchema,
} from "../schemas.js";

export function createServer(): McpServer {
  const server = new McpServer(
    {
      name: "app-store-mcp",
      version: "0.1.0",
    },
    {
      instructions:
        "Use these tools for read-only App Store metadata through Apple's iTunes Search API and RSS Feed Generator. No API key is required. Do not use for review scraping, private App Store Connect data, writes, or bulk collection.",
    },
  );

  server.registerTool(
    "config",
    {
      title: "App Store Config",
      description: "Inspect local App Store wrapper configuration without calling upstream Apple endpoints.",
      inputSchema: {},
      outputSchema: ConfigResultSchema.shape,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => toToolResult(ConfigResultSchema, await configTool({})),
  );

  server.registerTool(
    "health",
    {
      title: "App Store Health",
      description: "Check whether Apple's public App Store metadata endpoint is reachable.",
      inputSchema: {},
      outputSchema: HealthResultSchema.shape,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => toToolResult(HealthResultSchema, await healthTool({})),
  );

  server.registerTool(
    "search",
    {
      title: "Search App Store",
      description: "Search public App Store app metadata through the iTunes Search API.",
      inputSchema: SearchInputSchema.shape,
      outputSchema: SearchResultSchema.shape,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (input: z.infer<typeof SearchInputSchema>) =>
      toToolResult(SearchResultSchema, await searchTool(input)),
  );

  server.registerTool(
    "list",
    {
      title: "List App Store Chart",
      description: "List App Store top-free or top-paid apps through Apple's RSS Feed Generator.",
      inputSchema: ListInputSchema.shape,
      outputSchema: ListResultSchema.shape,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (input: z.infer<typeof ListInputSchema>) =>
      toToolResult(ListResultSchema, await listTool(input)),
  );

  server.registerTool(
    "get",
    {
      title: "Get App Store App",
      description: "Fetch one public App Store app by numeric id, app:<id>, or apps.apple.com URL.",
      inputSchema: GetInputSchema.shape,
      outputSchema: GetResultSchema.shape,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (input: z.infer<typeof GetInputSchema>) =>
      toToolResult(GetResultSchema, await getTool(input)),
  );

  return server;
}

interface OutputSchema {
  parse(output: unknown): Record<string, unknown>;
}

function toToolResult(schema: OutputSchema, output: unknown) {
  const parsed = schema.parse(output);
  return {
    content: [{ type: "text" as const, text: JSON.stringify(parsed, null, 2) }],
    structuredContent: parsed,
  };
}
