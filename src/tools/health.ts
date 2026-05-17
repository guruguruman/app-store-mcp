import { AppStoreClient } from "../client.js";
import { HealthInputSchema, HealthResultSchema } from "../schemas.js";

export async function healthTool(input: unknown, client = new AppStoreClient()) {
  HealthInputSchema.parse(input ?? {});
  return HealthResultSchema.parse(await client.health());
}
