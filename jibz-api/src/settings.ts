import { eq, sql } from "drizzle-orm";
import { getDb } from "./db/client.js";
import { appSettings } from "./db/schema.js";

const AWB_SEARCH = "public_awb_search";

/** Whether customers may also search by airline AWB. Off unless an administrator turns it on. */
export async function awbSearchEnabled(): Promise<boolean> {
  const db = await getDb();
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, AWB_SEARCH));
  return row?.value === true;
}

export async function setAwbSearch(enabled: boolean): Promise<void> {
  const db = await getDb();
  await db.insert(appSettings).values({ key: AWB_SEARCH, value: enabled })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: enabled, updatedAt: sql`now()` } });
}
