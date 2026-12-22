/** Seeds the regulatory_references table from src/regulatory/references.ts (upsert; safe to re-run). */
import { sql } from "drizzle-orm";
import { getDb } from "../src/db/client.js";
import { regulatoryReferences } from "../src/db/schema.js";
import { REGULATORY_REFERENCES } from "../src/regulatory/references.js";

try { (process as unknown as { loadEnvFile: (p: string) => void }).loadEnvFile(".env"); } catch { /* optional */ }
const db = await getDb();
for (const r of REGULATORY_REFERENCES) {
  const row = { ...r, updatedAt: new Date() };
  await db.insert(regulatoryReferences).values(row).onConflictDoUpdate({ target: regulatoryReferences.id, set: { ...row, updatedAt: sql`now()` } });
}
console.log(`Seeded ${REGULATORY_REFERENCES.length} regulatory references.`);
