import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { config } from "./config.js";
import { getDb } from "./db/client.js";
import { rateLimits } from "./db/schema.js";

export const hashIp = (ip: string) => createHash("sha256").update(`${config.ipHashSalt}:${ip}`).digest("hex").slice(0, 32);

const memory = new Map<string, { windowStart: number; count: number }>();

/** Fixed-window limiter backed by Postgres (shared across serverless instances); falls back to per-instance memory. */
export async function checkRateLimit(key: string, limit: number, windowMs = 60_000): Promise<{ allowed: boolean; count: number }> {
  const windowStart = Math.floor(Date.now() / windowMs) * windowMs;
  try {
    const db = await getDb();
    const [row] = await db.insert(rateLimits).values({ key, windowStart: new Date(windowStart), count: 1 })
      .onConflictDoUpdate({ target: [rateLimits.key, rateLimits.windowStart], set: { count: sql`${rateLimits.count} + 1` } })
      .returning({ count: rateLimits.count });
    if (Math.random() < 0.02) await db.delete(rateLimits).where(sql`${rateLimits.windowStart} < now() - interval '1 day'`);
    return { allowed: row!.count <= limit, count: row!.count };
  } catch {
    const cur = memory.get(key);
    const entry = cur && cur.windowStart === windowStart ? cur : { windowStart, count: 0 };
    entry.count++;
    memory.set(key, entry);
    if (memory.size > 5000) memory.clear();
    return { allowed: entry.count <= limit, count: entry.count };
  }
}
