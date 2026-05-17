#!/usr/bin/env bun
import { configTool } from "./tools/config.js";
import { getTool } from "./tools/get.js";
import { healthTool } from "./tools/health.js";
import { listTool } from "./tools/list.js";
import { searchTool } from "./tools/search.js";

type JsonValue = Record<string, unknown> | unknown[];

interface ParsedOptions {
  values: Record<string, string>;
}

async function main(): Promise<void> {
  const [command, ...args] = Bun.argv.slice(2);

  switch (command) {
    case "config":
      assertNoArgs(args);
      return printJson(await configTool({}));
    case "health":
      assertNoArgs(args);
      return printJson(await healthTool({}));
    case "search": {
      const options = parseOptions(args, {
        allowed: ["--query", "--country", "--lang", "--explicit", "--limit"],
        required: ["--query"],
        aliases: { "-q": "--query", "-l": "--limit" },
      });
      return printJson(
        await searchTool({
          query: options.values["--query"],
          country: options.values["--country"],
          lang: options.values["--lang"],
          explicit: options.values["--explicit"],
          limit: readLimit(options, 10),
        }),
      );
    }
    case "list": {
      const options = parseOptions(args, {
        allowed: ["--kind", "--country", "--limit", "--cursor"],
        aliases: { "-l": "--limit" },
      });
      return printJson(
        await listTool({
          kind: options.values["--kind"],
          country: options.values["--country"],
          limit: readLimit(options, 10),
          cursor: options.values["--cursor"],
        }),
      );
    }
    case "get": {
      const options = parseOptions(args, {
        allowed: ["--id", "--country"],
        required: ["--id"],
      });
      return printJson(await getTool({ id: options.values["--id"], country: options.values["--country"] }));
    }
    case "help":
    case "--help":
    case "-h":
    case undefined:
      printHelp();
      return;
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

function parseOptions(
  args: string[],
  spec: { allowed: string[]; required?: string[]; aliases?: Record<string, string> },
): ParsedOptions {
  const allowed = new Set(spec.allowed);
  const values: Record<string, string> = {};

  for (let index = 0; index < args.length; index += 1) {
    const rawName = args[index];
    if (!rawName.startsWith("-")) {
      throw new Error(`Unexpected positional argument: ${rawName}`);
    }

    const name = spec.aliases?.[rawName] ?? rawName;
    if (!allowed.has(name)) throw new Error(`Unknown option: ${rawName}`);

    const value = args[index + 1];
    if (!value || value.startsWith("-")) throw new Error(`Missing value for option: ${rawName}`);
    values[name] = value;
    index += 1;
  }

  for (const required of spec.required ?? []) {
    if (!values[required]) throw new Error(`Missing required option: ${required}`);
  }

  return { values };
}

function assertNoArgs(args: string[]): void {
  if (args.length > 0) throw new Error(`Unexpected argument: ${args[0]}`);
}

function readLimit(options: ParsedOptions, fallback: number): number {
  const raw = options.values["--limit"];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > 50) {
    throw new Error("--limit must be an integer between 1 and 50.");
  }
  return value;
}

function printJson(value: JsonValue): void {
  console.log(JSON.stringify(value, null, 2));
}

function printHelp(): void {
  console.log(`app-store-mcp

Usage:
  bun run cli -- config
  bun run cli -- health
  bun run cli -- search --query "rss reader" [--country US] [--limit 10]
  bun run cli -- list --kind top-free --country US [--limit 10]
  bun run cli -- get --id app:<app-id> [--country US]
`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
