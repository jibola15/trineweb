import { sql } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { trackingCounters } from "../db/schema.js";

export const TRACKING_NUMBER = /^TRN-\d{4}-\d{5,}$/;
/** References issued by Jibz for quote enquiries look similar, and customers do mix them up. */
export const ENQUIRY_REFERENCE = /^TRN-(NG|UK)-\d{2}-[0-9A-Z]+$/;

export const normalizeTrackingNumber = (raw: string) =>
  raw.trim().toUpperCase().replace(/[\s_–—]+/g, "-").replace(/-+/g, "-");

/** Atomic in Postgres: concurrent callers always receive different numbers. A failed create leaves a harmless gap. */
export async function nextTrackingNumber(year = new Date().getUTCFullYear()): Promise<string> {
  const db = await getDb();
  const [row] = await db.insert(trackingCounters).values({ year, lastNumber: 1 })
    .onConflictDoUpdate({ target: trackingCounters.year, set: { lastNumber: sql`${trackingCounters.lastNumber} + 1` } })
    .returning({ n: trackingCounters.lastNumber });
  return `TRN-${year}-${String(row!.n).padStart(5, "0")}`;
}
