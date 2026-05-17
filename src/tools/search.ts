import { AppStoreClient } from "../client.js";
import { SearchInputSchema, SearchResultSchema } from "../schemas.js";

export async function searchTool(input: unknown, client = new AppStoreClient()) {
  return SearchResultSchema.parse(await client.search(SearchInputSchema.parse(input)));
}
