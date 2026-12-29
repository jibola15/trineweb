import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { shipments, shipmentSegments, trackingEvents } from "../db/schema.js";
import { refreshCurrentStatus } from "../shipments/current-status.js";
import { canonicalCode, describeEvent, eventLocation, mapStatus } from "./status-map.js";
import { parseLocal } from "./time.js";
import type { AirlineTracking, ProviderId } from "./types.js";

type Shipment = typeof shipments.$inferSelect;

/**
 * Identifies an airline event across repeated syncs. The provider is left out so switching provider does not
 * duplicate history, and the time of day is left out because airlines correct it afterwards.
 */
const eventKey = (awb: string, e: AirlineTracking["events"][number], date: string) =>
  createHash("sha256").update([awb, canonicalCode(e.code), e.station ?? "", e.flight ?? "", date, Number.parseInt(e.pieces ?? "", 10) || ""].join("|")).digest("hex").slice(0, 40);

/** Saves new airline events and flight legs, then refreshes the shipment status. Existing events are never removed. */
export async function ingestTracking(shipment: Shipment, source: ProviderId, data: AirlineTracking): Promise<{ added: number }> {
  const db = await getDb();
  const isMaster = data.awb === shipment.airlineAwb;
  const route = {
    origin: shipment.originAirport ?? (isMaster ? data.origin : null),
    destination: shipment.destinationAirport ?? (isMaster ? data.destination : null),
  };

  const rows = new Map<string, typeof trackingEvents.$inferInsert>();
  for (const e of data.events) {
    const when = parseLocal(e.at);
    // A date in the future cannot be a confirmed event (allowing for time zones when the offset is missing).
    if (!when || when.at.getTime() > Date.now() + (when.offset ? 3_600_000 : 14 * 3_600_000)) continue;
    const externalEventId = eventKey(data.awb, e, when.date);
    rows.set(externalEventId, {
      shipmentId: shipment.id, status: mapStatus(e, route), location: eventLocation(e), eventDescription: describeEvent(e),
      remarks: e.pieces ? `${Number.parseInt(e.pieces, 10) || e.pieces} piece(s)` : null,
      eventDate: when.date, eventTime: when.time, utcOffset: when.offset, occurredAt: when.at, source, externalEventId,
    });
  }
  let added = 0;
  if (rows.size) {
    const saved = await db.insert(trackingEvents).values([...rows.values()])
      .onConflictDoUpdate({
        target: [trackingEvents.shipmentId, trackingEvents.externalEventId],
        // customer_visible is left alone: staff may have hidden the event.
        set: {
          status: sql`excluded.status`, eventTime: sql`excluded.event_time`, utcOffset: sql`excluded.utc_offset`, occurredAt: sql`excluded.occurred_at`,
        },
      }).returning({ inserted: sql<boolean>`(xmax = 0)` });
    added = saved.filter((r) => r.inserted).length;
  }

  const legs = new Map<string, typeof shipmentSegments.$inferInsert>();
  for (const l of data.legs) {
    const externalKey = [data.awb, l.flight ?? "", l.origin, l.destination].join("|");
    legs.set(externalKey, {
      shipmentId: shipment.id, airlineId: isMaster ? shipment.airlineId : null, airlineAwb: data.awb, origin: l.origin, destination: l.destination,
      flightNumber: l.flight, departureDate: parseLocal(l.departure)?.at, departureActual: l.departureActual,
      arrivalDate: parseLocal(l.arrival)?.at, arrivalActual: l.arrivalActual,
      segmentStatus: l.arrivalActual ? "arrived" : l.departureActual ? "departed" : "planned", source, externalKey, updatedAt: new Date(),
    });
  }
  if (legs.size) {
    await db.insert(shipmentSegments).values([...legs.values()]).onConflictDoUpdate({
      target: [shipmentSegments.shipmentId, shipmentSegments.externalKey],
      set: {
        departureDate: sql`excluded.departure_date`, departureActual: sql`excluded.departure_actual`, arrivalDate: sql`excluded.arrival_date`,
        arrivalActual: sql`excluded.arrival_actual`, segmentStatus: sql`excluded.segment_status`, updatedAt: sql`now()`,
      },
    });
    const last = data.legs.filter((l) => l.destination === route.destination).map((l) => parseLocal(l.arrival)?.at).filter((d) => d !== undefined)
      .sort((a, b) => b.getTime() - a.getTime())[0];
    if (last) await db.update(shipments).set({ airlineEta: last }).where(eq(shipments.id, shipment.id));
  }
  if (rows.size) await refreshCurrentStatus(shipment.id);
  return { added };
}
