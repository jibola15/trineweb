import { and, desc, eq, gte, ilike, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { audit, changes } from "../audit.js";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { airlines, auditLogs, customers, emailNotifications, shipments, shipmentSegments, trackingEvents, trackingSyncLogs } from "../db/schema.js";
import { HttpError } from "../http.js";
import { notifyStatus } from "../notifications/shipment.js";
import { awbError, checkDigitOk, isIataAwb, normalizeAwb } from "./awb.js";
import { checkCourierWaybill } from "./courier.js";
import { refreshCurrentStatus } from "./current-status.js";
import type { CreateShipment, ManualEvent, Segment, ShipmentFields, ShipmentFilters } from "./input.js";
import { nextTrackingNumber } from "./numbers.js";
import { STATUS_LABELS, type ShipmentStatus } from "./status.js";

export interface Actor { id: string; email: string }
export const PAGE_SIZE = 25;

/** Every read applies this: deleted shipments are hidden, and test shipments never appear in production. */
export const liveShipment = () => and(isNull(shipments.deletedAt), config.isProduction ? eq(shipments.isTest, false) : undefined)!;

const like = (v: string) => `%${v.replace(/[\\%_]/g, "\\$&")}%`;

const pgCode = (e: unknown): string | undefined => {
  const err = e as { code?: string; cause?: unknown } | undefined;
  return err?.code && /^\d{5}$/.test(err.code) ? err.code : err?.cause ? pgCode(err.cause) : undefined;
};
async function uniqueOr409<T>(message: string, fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) { if (pgCode(e) === "23505") throw new HttpError(409, message); throw e; }
}
const HOUSE_AWB_TAKEN = "Another shipment already uses this House AWB with the same Master AWB";

export async function getShipment(id: string) {
  const db = await getDb();
  const [row] = await db.select().from(shipments).where(and(eq(shipments.id, id), liveShipment()));
  if (!row) throw new HttpError(404, "Shipment not found");
  return row;
}

/** Normalises the AWB and checks it against the airline's rules. A failed check digit is only a warning. */
async function checkAwb(airlineId: string | null | undefined, rawAwb: string | null | undefined) {
  const db = await getDb();
  const [airline] = airlineId ? await db.select().from(airlines).where(eq(airlines.id, airlineId)) : [];
  if (airlineId && !airline) throw new HttpError(400, "Unknown airline");
  if (!rawAwb) return { awb: null, warnings: [] as string[] };
  const courier = airline && checkCourierWaybill(airline.airlineName, rawAwb);
  if (courier) {
    if ("error" in courier) throw new HttpError(400, courier.error);
    return { awb: courier.waybill, warnings: [] as string[] };
  }
  const awb = normalizeAwb(rawAwb);
  const error = airline && awbError(awb, airline.airlineName, airline);
  if (error) throw new HttpError(400, error);
  return { awb, warnings: isIataAwb(awb) && !checkDigitOk(awb) ? [`Please double-check AWB ${awb}: its check digit does not match`] : [] };
}

/** Links to the shared customers table by email. Existing customer records are reused, never overwritten. */
async function linkCustomer(f: ShipmentFields): Promise<string | null> {
  if (!f.customerEmail) return null;
  const db = await getDb();
  const find = () => db.select({ id: customers.id }).from(customers).where(sql`lower(${customers.email}) = ${f.customerEmail}`).limit(1);
  const [found] = await find();
  if (found) return found.id;
  const [made] = await db.insert(customers).values({ fullName: f.customerName, company: f.customerCompany, email: f.customerEmail, phone: f.customerPhone })
    .onConflictDoNothing().returning({ id: customers.id });
  return made?.id ?? (await find())[0]?.id ?? null;
}

export async function createShipment(input: z.infer<typeof CreateShipment>, actor: Actor) {
  const { currentStatus, ...f } = input;
  const db = await getDb();
  const { awb, warnings } = await checkAwb(f.airlineId, f.airlineAwb);
  const customerId = await linkCustomer(f);
  const trackingNumber = await nextTrackingNumber();
  const [row] = await uniqueOr409(HOUSE_AWB_TAKEN, () => db.insert(shipments).values({
    ...f, airlineAwb: awb, customerId, trackingNumber, currentStatus, createdBy: actor.id, isTest: !config.isProduction,
  }).returning());
  const now = lagosNow();
  const backdate = currentStatus === "booking_confirmed" && f.bookingDate < now.date;
  const date = backdate ? f.bookingDate : now.date;
  await db.insert(trackingEvents).values({
    shipmentId: row!.id, status: currentStatus, eventDescription: STATUS_LABELS[currentStatus],
    location: ["booking_confirmed", "shipment_received", "processing", "ready_for_dispatch", "departed_origin"].includes(currentStatus) ? f.origin : null,
    eventDate: date, eventTime: backdate ? null : now.time, utcOffset: backdate ? null : "+01:00",
    occurredAt: new Date(`${date}T${backdate ? "00:00" : now.time}:00+01:00`), source: "manual", createdBy: actor.id,
  });
  await refreshCurrentStatus(row!.id, { notify: false });
  await audit(actor.email, "shipment.created", "shipment", row!.id, { trackingNumber, status: currentStatus });
  await notifyStatus(row!, currentStatus);
  return { shipment: await getShipment(row!.id), warnings };
}

/** Staff work in Nigerian time (UTC+1, no daylight saving). */
function lagosNow() {
  const iso = new Date(Date.now() + 3_600_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

export async function updateShipment(id: string, f: ShipmentFields, actor: Actor) {
  const db = await getDb();
  const before = await getShipment(id);
  const { awb, warnings } = await checkAwb(f.airlineId, f.airlineAwb);
  const values = {
    ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v ?? null])), airlineAwb: awb,
    customerId: f.customerEmail === before.customerEmail ? before.customerId : await linkCustomer(f),
  } as Partial<typeof shipments.$inferInsert>;
  const trackingChanged = awb !== before.airlineAwb || (f.airlineId ?? null) !== before.airlineId;
  const [row] = await uniqueOr409(HOUSE_AWB_TAKEN, () => db.update(shipments).set({
    ...values, updatedAt: new Date(), ...(trackingChanged ? { nextSyncAt: null, syncFailures: 0, airlineEta: null } : {}),
  }).where(eq(shipments.id, id)).returning());
  await audit(actor.email, "shipment.updated", "shipment", id, changes(before, values));
  return { shipment: row!, warnings };
}

/** Soft delete: the shipment disappears from the site and dashboard, but the record and its audit trail are kept. */
export async function deleteShipment(id: string, input: { confirm: string; reason: string }, actor: Actor) {
  const s = await getShipment(id);
  if (input.confirm.trim().toUpperCase() !== s.trackingNumber) throw new HttpError(400, "The tracking number does not match");
  const db = await getDb();
  await db.update(shipments).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(shipments.id, id));
  await audit(actor.email, "shipment.deleted", "shipment", id, { trackingNumber: s.trackingNumber, reason: input.reason });
}

export async function addManualEvent(id: string, e: z.infer<typeof ManualEvent>, actor: Actor) {
  await getShipment(id);
  const occurredAt = new Date(`${e.date}T${e.time}:00${e.utcOffset}`);
  if (occurredAt.getTime() > Date.now() + 5 * 60_000) throw new HttpError(400, "A milestone cannot be in the future. Use the estimated arrival date for expected dates.");
  const db = await getDb();
  const [row] = await db.insert(trackingEvents).values({
    shipmentId: id, status: e.status, eventDescription: STATUS_LABELS[e.status], location: e.location, remarks: e.remarks,
    eventDate: e.date, eventTime: e.time, utcOffset: e.utcOffset, occurredAt, source: "manual", customerVisible: e.customerVisible, createdBy: actor.id,
  }).returning();
  await audit(actor.email, "event.added", "shipment", id, { status: e.status, visible: e.customerVisible, location: e.location });
  const currentStatus = await refreshCurrentStatus(id);
  return { event: row!, currentStatus };
}

async function getEvent(shipmentId: string, eventId: string) {
  const db = await getDb();
  const [e] = await db.select().from(trackingEvents).where(and(eq(trackingEvents.id, eventId), eq(trackingEvents.shipmentId, shipmentId)));
  if (!e) throw new HttpError(404, "Event not found");
  return e;
}

export async function setEventVisibility(shipmentId: string, eventId: string, visible: boolean, actor: Actor): Promise<ShipmentStatus> {
  await getShipment(shipmentId);
  await getEvent(shipmentId, eventId);
  const db = await getDb();
  await db.update(trackingEvents).set({ customerVisible: visible }).where(eq(trackingEvents.id, eventId));
  await audit(actor.email, visible ? "event.shown" : "event.hidden", "shipment", shipmentId, { eventId });
  return refreshCurrentStatus(shipmentId, { notify: false });
}

export async function deleteEvent(shipmentId: string, eventId: string, actor: Actor): Promise<ShipmentStatus> {
  await getShipment(shipmentId);
  const e = await getEvent(shipmentId, eventId);
  // An airline event would only come back on the next sync.
  if (e.source !== "manual") throw new HttpError(400, "Airline events cannot be deleted. Hide the event instead.");
  const db = await getDb();
  await db.delete(trackingEvents).where(eq(trackingEvents.id, eventId));
  await audit(actor.email, "event.deleted", "shipment", shipmentId, { status: e.status, location: e.location, occurredAt: e.occurredAt, remarks: e.remarks });
  return refreshCurrentStatus(shipmentId, { notify: false });
}

export async function addSegment(id: string, s: z.infer<typeof Segment>, actor: Actor) {
  await getShipment(id);
  const { awb, warnings } = await checkAwb(s.airlineId, s.airlineAwb);
  const db = await getDb();
  const [row] = await db.insert(shipmentSegments).values({
    shipmentId: id, airlineId: s.airlineId, airlineAwb: awb, origin: s.origin, destination: s.destination, flightNumber: s.flightNumber,
    departureDate: s.departureDate ? new Date(s.departureDate) : null, arrivalDate: s.arrivalDate ? new Date(s.arrivalDate) : null,
    segmentStatus: s.segmentStatus, departureActual: ["departed", "arrived"].includes(s.segmentStatus), arrivalActual: s.segmentStatus === "arrived", source: "manual",
  }).returning();
  if (awb) await db.update(shipments).set({ nextSyncAt: null }).where(eq(shipments.id, id));
  await audit(actor.email, "segment.added", "shipment", id, { origin: s.origin, destination: s.destination, flight: s.flightNumber });
  return { segment: row!, warnings };
}

export async function deleteSegment(id: string, segmentId: string, actor: Actor) {
  await getShipment(id);
  const db = await getDb();
  const [row] = await db.delete(shipmentSegments).where(and(eq(shipmentSegments.id, segmentId), eq(shipmentSegments.shipmentId, id), eq(shipmentSegments.source, "manual"))).returning();
  if (!row) throw new HttpError(400, "Only flight legs added by staff can be removed");
  await audit(actor.email, "segment.deleted", "shipment", id, { origin: row.origin, destination: row.destination, flight: row.flightNumber });
}

export async function listShipments(f: z.infer<typeof ShipmentFilters>) {
  const db = await getDb();
  const where: (SQL | undefined)[] = [
    liveShipment(),
    f.q ? or(...[shipments.trackingNumber, shipments.customerName, shipments.customerCompany, shipments.airlineAwb, shipments.houseAwb, shipments.customerReference].map((c) => ilike(c, like(f.q!)))) : undefined,
    f.trackingNumber ? ilike(shipments.trackingNumber, like(f.trackingNumber)) : undefined,
    f.customer ? or(...[shipments.customerName, shipments.customerCompany, shipments.customerEmail].map((c) => ilike(c, like(f.customer!)))) : undefined,
    f.airlineId ? eq(shipments.airlineId, f.airlineId) : undefined,
    f.status ? eq(shipments.currentStatus, f.status) : undefined,
    f.origin ? or(...[shipments.origin, shipments.originCountry, shipments.originAirport].map((c) => ilike(c, like(f.origin!)))) : undefined,
    f.destination ? or(...[shipments.destination, shipments.destinationCountry, shipments.destinationAirport].map((c) => ilike(c, like(f.destination!)))) : undefined,
    f.bookedFrom ? gte(shipments.bookingDate, f.bookedFrom) : undefined,
    f.bookedTo ? lte(shipments.bookingDate, f.bookedTo) : undefined,
  ];
  const [rows, [count]] = await Promise.all([
    db.select({
      id: shipments.id, trackingNumber: shipments.trackingNumber, customerName: shipments.customerName, customerCompany: shipments.customerCompany,
      airlineName: airlines.airlineName, airlineAwb: shipments.airlineAwb, origin: shipments.origin, destination: shipments.destination,
      currentStatus: shipments.currentStatus, bookingDate: shipments.bookingDate, estimatedArrival: shipments.estimatedArrival,
      updatedAt: shipments.updatedAt, isTest: shipments.isTest, syncFailures: shipments.syncFailures,
    }).from(shipments).leftJoin(airlines, eq(airlines.id, shipments.airlineId)).where(and(...where))
      .orderBy(desc(shipments.createdAt)).limit(PAGE_SIZE).offset((f.page - 1) * PAGE_SIZE),
    db.select({ n: sql<number>`count(*)::int` }).from(shipments).where(and(...where)),
  ]);
  return { shipments: rows, total: count!.n, page: f.page, pageSize: PAGE_SIZE };
}

/** Everything the dashboard shows for one shipment, internal data included. */
export async function shipmentDetail(id: string) {
  const shipment = await getShipment(id);
  const db = await getDb();
  const [airline, events, segments, syncLogs, history, emails] = await Promise.all([
    shipment.airlineId ? db.select().from(airlines).where(eq(airlines.id, shipment.airlineId)).then((r) => r[0] ?? null) : null,
    db.select().from(trackingEvents).where(eq(trackingEvents.shipmentId, id)).orderBy(desc(trackingEvents.occurredAt), desc(trackingEvents.createdAt)),
    db.select().from(shipmentSegments).where(eq(shipmentSegments.shipmentId, id)).orderBy(sql`${shipmentSegments.departureDate} asc nulls last`, shipmentSegments.createdAt),
    db.select().from(trackingSyncLogs).where(eq(trackingSyncLogs.shipmentId, id)).orderBy(desc(trackingSyncLogs.syncedAt)).limit(10),
    db.select({ actor: auditLogs.actor, action: auditLogs.action, details: auditLogs.details, createdAt: auditLogs.createdAt }).from(auditLogs)
      .where(and(eq(auditLogs.entity, "shipment"), eq(auditLogs.entityId, id))).orderBy(desc(auditLogs.createdAt)).limit(30),
    db.select({ key: emailNotifications.notificationKey, status: emailNotifications.status, sentAt: emailNotifications.sentAt, createdAt: emailNotifications.createdAt })
      .from(emailNotifications).where(eq(emailNotifications.shipmentId, id)).orderBy(desc(emailNotifications.createdAt)),
  ]);
  return { shipment, airline, events, segments, syncLogs, history, emails };
}
