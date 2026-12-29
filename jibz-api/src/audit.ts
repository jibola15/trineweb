import { getDb } from "./db/client.js";
import { auditLogs } from "./db/schema.js";

export async function audit(actor: string, action: string, entity: string, entityId: string, details?: unknown): Promise<void> {
  const db = await getDb();
  await db.insert(auditLogs).values({ actor, action, entity, entityId, details: details ?? null });
}

/** Only the fields that changed, as { field: [before, after] }. */
export function changes(before: Record<string, unknown>, after: Record<string, unknown>) {
  const out: Record<string, [unknown, unknown]> = {};
  for (const [k, v] of Object.entries(after)) if (JSON.stringify(before[k] ?? null) !== JSON.stringify(v ?? null)) out[k] = [before[k] ?? null, v ?? null];
  return out;
}
