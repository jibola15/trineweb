import { and, eq, isNotNull } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { shipments, trackingEvents } from "../db/schema.js";
import { notifyStatus } from "../notifications/shipment.js";
import { journeyRank, type ShipmentStatus } from "./status.js";

/**
 * Recalculates the current status from the newest customer-visible event, manual or airline, and emails the
 * customer if it changed. Internal-only events never affect what customers see.
 */
export async function refreshCurrentStatus(shipmentId: string, opts: { notify?: boolean } = {}): Promise<ShipmentStatus> {
  const db = await getDb();
  const [before] = await db.select().from(shipments).where(eq(shipments.id, shipmentId));
  if (!before) throw new Error("Shipment not found");
  const events = await db.select({ status: trackingEvents.status, occurredAt: trackingEvents.occurredAt, createdAt: trackingEvents.createdAt })
    .from(trackingEvents)
    .where(and(eq(trackingEvents.shipmentId, shipmentId), eq(trackingEvents.customerVisible, true), isNotNull(trackingEvents.status)));
  events.sort((a, b) =>
    b.occurredAt.getTime() - a.occurredAt.getTime()
    || journeyRank(b.status!) - journeyRank(a.status!)
    || b.createdAt.getTime() - a.createdAt.getTime());
  const status = events[0]?.status ?? "booking_confirmed";
  await db.update(shipments).set({ currentStatus: status, lastEventAt: events[0]?.occurredAt ?? null, updatedAt: new Date() }).where(eq(shipments.id, shipmentId));
  if (opts.notify !== false && status !== before.currentStatus) await notifyStatus(before, status);
  return status;
}
