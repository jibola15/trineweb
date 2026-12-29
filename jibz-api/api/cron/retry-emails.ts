import { and, eq, lt, or, sql } from "drizzle-orm";
import { config } from "../../src/config.js";
import { getDb } from "../../src/db/client.js";
import { emailNotifications } from "../../src/db/schema.js";
import { sendEmail } from "../../src/email/send.js";

/** Resends failed escalation and shipment emails (up to 8 attempts). Triggered daily by Vercel Cron; can also be called manually with the secret. */
export async function GET(req: Request): Promise<Response> {
  if (!config.cronSecret || req.headers.get("authorization") !== `Bearer ${config.cronSecret}`) return new Response("Unauthorized", { status: 401 });
  const db = await getDb();
  const rows = await db.select().from(emailNotifications).where(and(
    // "pending" for this long means the function stopped before it could record the result.
    or(eq(emailNotifications.status, "failed"), and(eq(emailNotifications.status, "pending"), sql`${emailNotifications.createdAt} < now() - interval '15 minutes'`)),
    lt(emailNotifications.attempts, 8),
  )).limit(50);
  let sent = 0;
  for (const r of rows) {
    const res = await sendEmail({ to: r.toAddresses, subject: r.subject, html: r.bodyHtml, text: r.bodyText, ...(r.shipmentId ? { from: config.trackingEmailFrom } : {}) });
    await db.update(emailNotifications).set(res.ok
      ? { status: "sent", attempts: r.attempts + 1, providerId: res.id, sentAt: new Date(), lastError: null }
      : { status: "failed", attempts: r.attempts + 1, lastError: res.error }).where(eq(emailNotifications.id, r.id));
    if (res.ok) sent++;
  }
  return Response.json({ checked: rows.length, sent });
}
