import { AppStoreClient } from "../client.js";
import { ListInputSchema, ListResultSchema } from "../schemas.js";

export async function listTool(input: unknown, client = new AppStoreClient()) {
  return ListResultSchema.parse(await client.list(ListInputSchema.parse(input ?? {})));
}
