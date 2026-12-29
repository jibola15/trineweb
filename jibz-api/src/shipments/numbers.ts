import { sql } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { trackingCounters } from "../db/schema.js";

/** TRN-YYYYMM-00001. The month is optional so numbers issued in the earlier TRN-YYYY-00001 format still work. */
export const TRACKING_NUMBER = /^TRN-\d{4}(0[1-9]|1[0-2])?-\d{5,}$/;
/** References issued by Jibz for quote enquiries look similar, and customers do mix them up. */
export const ENQUIRY_REFERENCE = /^TRN-(NG|UK)-\d{2}-[0-9A-Z]+$/;

export const normalizeTrackingNumber = (raw: string) =>
  raw.trim().toUpperCase().replace(/[\s_–—]+/g, "-").replace(/-+/g, "-");

/** The current month in Nigerian time (UTC+1), e.g. 202612. */
export const currentPeriod = (now = Date.now()) => Number(new Date(now + 3_600_000).toISOString().slice(0, 7).replace("-", ""));

/** Numbering restarts at 00001 each month. Atomic in Postgres: concurrent callers always receive different numbers. A failed create leaves a harmless gap. */
export async function nextTrackingNumber(period = currentPeriod()): Promise<string> {
  const db = await getDb();
  const [row] = await db.insert(trackingCounters).values({ period, lastNumber: 1 })
    .onConflictDoUpdate({ target: trackingCounters.period, set: { lastNumber: sql`${trackingCounters.lastNumber} + 1` } })
    .returning({ n: trackingCounters.lastNumber });
  return `TRN-${period}-${String(row!.n).padStart(5, "0")}`;
}
