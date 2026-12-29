import { eq } from "drizzle-orm";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { emailNotifications, type shipments } from "../db/schema.js";
import { sendEmail } from "../email/send.js";
import type { ShipmentStatus } from "../shipments/status.js";
import { NOTIFICATIONS, shipmentEmail } from "./shipment-template.js";

/**
 * Emails the customer about a new status, at most once per status per shipment (unique index on the outbox).
 * Never throws: a notification problem must not undo a tracking update. Failures are retried by the email cron.
 */
export async function notifyStatus(s: typeof shipments.$inferSelect, status: ShipmentStatus): Promise<void> {
  if (!s.notifyCustomer || !s.customerEmail || s.isTest || !NOTIFICATIONS[status]) return;
  try {
    const db = await getDb();
    const mail = shipmentEmail({
      status, trackingNumber: s.trackingNumber, customerName: s.customerName, origin: s.origin, destination: s.destination,
      url: `${config.trackingPageUrl}?number=${encodeURIComponent(s.trackingNumber)}`,
    });
    const [row] = await db.insert(emailNotifications).values({
      shipmentId: s.id, notificationKey: status, toAddresses: [s.customerEmail], subject: mail.subject, bodyHtml: mail.html, bodyText: mail.text,
    }).onConflictDoNothing().returning({ id: emailNotifications.id });
    if (!row) return;
    const sent = await sendEmail({ to: [s.customerEmail], ...mail, from: config.trackingEmailFrom });
    await db.update(emailNotifications).set(sent.ok
      ? { status: "sent", attempts: 1, providerId: sent.id, sentAt: new Date() }
      : { status: "failed", attempts: 1, lastError: sent.error }).where(eq(emailNotifications.id, row.id));
    if (!sent.ok) console.error("[notifyStatus] email failed", sent.error);
  } catch (e) { console.error("[notifyStatus]", e); }
}
