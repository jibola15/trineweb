import { and, asc, eq } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { airlines, shipments, shipmentSegments, trackingEvents } from "../db/schema.js";
import { airportName } from "./airports.js";
import { courierTracking } from "./courier.js";
import { liveShipment } from "./service.js";
import { JOURNEY, journeyRank, SHIPMENT_TYPE_LABELS, STATUS_LABELS, type ShipmentStatus } from "./status.js";

type Shipment = typeof shipments.$inferSelect;

export async function findByTrackingNumber(trackingNumber: string): Promise<Shipment | undefined> {
  const db = await getDb();
  return (await db.select().from(shipments).where(and(eq(shipments.trackingNumber, trackingNumber), liveShipment())))[0];
}

/** An AWB shared by several shipments (a consolidation) identifies none of them. */
export async function findByAwb(awb: string): Promise<{ shipment?: Shipment; ambiguous: boolean }> {
  const db = await getDb();
  const rows = await db.select().from(shipments).where(and(eq(shipments.airlineAwb, awb), liveShipment())).limit(2);
  return { shipment: rows.length === 1 ? rows[0] : undefined, ambiguous: rows.length > 1 };
}

/**
 * The only shape customers receive. Fields are listed one by one so that new columns stay private by default:
 * no customer details, internal notes, staff names or hidden events.
 */
export async function publicShipment(s: Shipment) {
  const db = await getDb();
  const [airline, events, segments] = await Promise.all([
    s.airlineId ? db.select({ name: airlines.airlineName }).from(airlines).where(eq(airlines.id, s.airlineId)).then((r) => r[0]) : undefined,
    db.select().from(trackingEvents).where(and(eq(trackingEvents.shipmentId, s.id), eq(trackingEvents.customerVisible, true))).orderBy(asc(trackingEvents.occurredAt), asc(trackingEvents.createdAt)),
    db.select().from(shipmentSegments).where(eq(shipmentSegments.shipmentId, s.id)).orderBy(asc(shipmentSegments.departureDate)),
  ]);

  const confirmed = new Set(events.map((e) => e.status).filter((x): x is ShipmentStatus => x !== null));
  const reached = journeyRank(s.currentStatus) >= 0 ? journeyRank(s.currentStatus) : Math.max(-1, ...[...confirmed].map(journeyRank));
  const milestones = s.currentStatus === "cancelled" ? [] : JOURNEY.flatMap((status, rank) => {
    const state = status === s.currentStatus ? "current" : rank <= reached ? (confirmed.has(status) ? "completed" : null) : "upcoming";
    // Steps passed without a recorded event are left out rather than shown as confirmed. A transit hub is optional.
    if (!state || (state === "upcoming" && status === "arrived_transit_hub")) return [];
    return [{ status, label: STATUS_LABELS[status], state }];
  });

  const courier = courierTracking(airline?.name, s.airlineAwb);
  return {
    trackingNumber: s.trackingNumber,
    shipmentType: SHIPMENT_TYPE_LABELS[s.shipmentType],
    airline: airline?.name ?? null,
    awb: s.airlineAwb,
    courier,
    origin: { place: s.origin, country: s.originCountry },
    destination: { place: s.destination, country: s.destinationCountry },
    bookingDate: s.bookingDate,
    estimatedArrival: s.currentStatus === "cancelled" ? null : s.airlineEta?.toISOString().slice(0, 10) ?? s.estimatedArrival,
    status: { code: s.currentStatus, label: STATUS_LABELS[s.currentStatus] },
    lastUpdate: (s.lastEventAt ?? s.updatedAt).toISOString(),
    lastSyncedAt: s.lastSyncedAt?.toISOString() ?? null,
    airlineDataPending: Boolean(s.airlineAwb) && !courier && !events.some((e) => e.source !== "manual"),
    isTestData: s.isTest || events.some((e) => e.source === "mock"),
    milestones,
    events: events.map((e) => ({
      status: e.status, description: e.eventDescription, location: e.location, date: e.eventDate, time: e.eventTime?.slice(0, 5) ?? null,
      utcOffset: e.utcOffset, remarks: e.remarks, source: e.source === "manual" ? "trine" : "airline",
    })).reverse(),
    flights: segments.map((g) => ({
      flight: g.flightNumber, origin: airportName(g.origin), destination: airportName(g.destination),
      departure: g.departureDate?.toISOString() ?? null, departureConfirmed: g.departureActual,
      arrival: g.arrivalDate?.toISOString() ?? null, arrivalConfirmed: g.arrivalActual, status: g.segmentStatus,
    })),
  };
}
