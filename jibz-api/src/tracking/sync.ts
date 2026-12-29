import { and, asc, eq, gt, isNotNull, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { airlines, shipments, shipmentSegments, trackingRegistrations, trackingSyncLogs } from "../db/schema.js";
import { isIataAwb } from "../shipments/awb.js";
import { FINAL_STATUSES, isFinal } from "../shipments/status.js";
import { ingestTracking } from "./ingest.js";
import { resolveAdapter } from "./providers/index.js";
import { withRetry } from "./request.js";
import { ProviderError, type AirlineTracking, type ProviderId, type TrackingAdapter } from "./types.js";

type Shipment = typeof shipments.$inferSelect;
export type SyncTrigger = "manual" | "cron" | "customer" | "webhook";
export interface SyncOutcome { status: "success" | "no_data" | "subscribed" | "skipped" | "failed"; added: number; message: string }

const DAY = 86_400_000;
/** Shipments older than this are assumed abandoned, so they stop using API credits. */
const MAX_AGE_DAYS = 120;
const minutes = (n: number) => new Date(Date.now() + n * 60_000);

const due = () => or(isNull(shipments.nextSyncAt), lte(shipments.nextSyncAt, new Date()));
const syncable = () => and(
  isNull(shipments.deletedAt), isNotNull(shipments.airlineAwb), isNotNull(shipments.airlineId),
  notInArray(shipments.currentStatus, FINAL_STATUSES),
  gt(shipments.bookingDate, new Date(Date.now() - MAX_AGE_DAYS * DAY).toISOString().slice(0, 10)),
);

/** Whether a customer viewing this shipment should trigger a refresh. */
export const isStale = (s: Shipment) =>
  Boolean(s.airlineAwb && s.airlineId) && !isFinal(s.currentStatus) && (!s.nextSyncAt || s.nextSyncAt <= new Date())
  && new Date(s.bookingDate).getTime() > Date.now() - MAX_AGE_DAYS * DAY;

/** Atomically reserves the shipment so parallel requests make one provider call between them. */
async function claim(id: string, force: boolean): Promise<boolean> {
  const db = await getDb();
  // Staff may override the schedule, but not press the button more than once a minute.
  const free = force
    ? or(isNull(shipments.lastSyncedAt), lte(shipments.lastSyncedAt, new Date(Date.now() - 60_000)))
    : due();
  const rows = await db.update(shipments).set({ nextSyncAt: minutes(config.syncIntervalMinutes) }).where(and(eq(shipments.id, id), free)).returning({ id: shipments.id });
  return rows.length > 0;
}

/** Registers the AWB unless a current registration exists. Returns true if it was registered just now. */
async function ensureRegistered(adapter: TrackingAdapter, awb: string): Promise<boolean> {
  if (!adapter.register) return false;
  const db = await getDb();
  const expiresAt = adapter.registrationDays ? new Date(Date.now() + adapter.registrationDays * DAY) : null;
  const [mine] = await db.insert(trackingRegistrations).values({ provider: adapter.id, awb, expiresAt })
    .onConflictDoUpdate({
      target: [trackingRegistrations.provider, trackingRegistrations.awb],
      set: { registeredAt: sql`now()`, expiresAt },
      setWhere: sql`${trackingRegistrations.expiresAt} < now()`,
    }).returning({ awb: trackingRegistrations.awb });
  if (!mine) return false;
  try { await adapter.register(awb); } catch (e) { await forgetRegistration(adapter.id, awb); throw e; }
  return true;
}

async function forgetRegistration(provider: ProviderId, awb: string) {
  const db = await getDb();
  await db.delete(trackingRegistrations).where(and(eq(trackingRegistrations.provider, provider), eq(trackingRegistrations.awb, awb)));
}

async function syncAwb(shipment: Shipment, awb: string, adapter: TrackingAdapter): Promise<SyncOutcome> {
  if (!adapter.configured()) return { status: "skipped", added: 0, message: `${adapter.label} is not configured: ${adapter.setupHint}` };
  try {
    await ensureRegistered(adapter, awb);
    if (!adapter.fetch) return { status: "subscribed", added: 0, message: `${adapter.label} sends updates automatically when the airline reports them` };
    let data: AirlineTracking | null;
    try { data = await withRetry(() => adapter.fetch!(awb)); } catch (e) {
      if (!(e instanceof ProviderError && e.code === "not_registered")) throw e;
      await forgetRegistration(adapter.id, awb);
      await ensureRegistered(adapter, awb);
      data = null;
    }
    if (!data) return { status: "no_data", added: 0, message: "The airline has not provided tracking information yet" };
    const { added } = await ingestTracking(shipment, adapter.id, data);
    return { status: "success", added, message: added ? `${added} new event(s)` : "No new events" };
  } catch (e) {
    // Only provider messages are safe to show and store; anything else goes to the server log.
    if (!(e instanceof ProviderError)) console.error("[sync]", shipment.trackingNumber, e);
    return { status: "failed", added: 0, message: e instanceof ProviderError ? e.message : "Unexpected error while saving tracking data" };
  }
}

/** Synchronises every AWB on the shipment: its master AWB plus any connecting-airline AWBs on its segments. */
export async function syncShipment(id: string, trigger: SyncTrigger): Promise<SyncOutcome> {
  const db = await getDb();
  const [row] = await db.select({ shipment: shipments, airline: airlines }).from(shipments)
    .leftJoin(airlines, eq(airlines.id, shipments.airlineId)).where(and(eq(shipments.id, id), isNull(shipments.deletedAt)));
  if (!row) return { status: "skipped", added: 0, message: "Shipment not found" };
  const { shipment, airline } = row;

  const targets = new Map<string, TrackingAdapter>();
  const own = resolveAdapter(airline);
  if (own && shipment.airlineAwb && isIataAwb(shipment.airlineAwb)) targets.set(shipment.airlineAwb, own);
  const legs = await db.select({ awb: shipmentSegments.airlineAwb, airline: airlines }).from(shipmentSegments)
    .innerJoin(airlines, eq(airlines.id, shipmentSegments.airlineId)).where(and(eq(shipmentSegments.shipmentId, id), isNotNull(shipmentSegments.airlineAwb)));
  for (const l of legs) {
    const adapter = resolveAdapter(l.airline);
    if (adapter && l.awb && isIataAwb(l.awb) && !targets.has(l.awb)) targets.set(l.awb, adapter);
  }
  if (!targets.size) {
    // Nothing to call: look again tomorrow so manual shipments do not crowd the scheduled run.
    if (trigger !== "manual") await db.update(shipments).set({ nextSyncAt: minutes(1440) }).where(eq(shipments.id, id));
    return { status: "skipped", added: 0, message: "This shipment is updated manually: it has no AWB, or its airline has no tracking provider" };
  }
  if (!(await claim(id, trigger === "manual"))) return { status: "skipped", added: 0, message: "Already synchronised moments ago" };

  const outcomes: SyncOutcome[] = [];
  for (const [awb, adapter] of targets) {
    const o = await syncAwb(shipment, awb, adapter);
    outcomes.push(o);
    await db.insert(trackingSyncLogs).values({
      shipmentId: id, provider: adapter.id, trigger, syncStatus: o.status, eventsAdded: o.added, errorMessage: o.status === "failed" || o.status === "skipped" ? o.message : null,
    });
  }
  const failed = outcomes.find((o) => o.status === "failed");
  const reached = outcomes.some((o) => o.status === "success" || o.status === "no_data");
  const failures = failed ? shipment.syncFailures + 1 : 0;
  await db.update(shipments).set({
    ...(reached ? { lastSyncedAt: new Date() } : {}),
    syncFailures: failures,
    // Back off after failures: 15 min, 30 min, 1 h … up to a day.
    ...(failed ? { nextSyncAt: minutes(Math.min(15 * 2 ** (failures - 1), 1440)) } : {}),
  }).where(eq(shipments.id, id));

  const best = failed ?? outcomes.find((o) => o.status === "success") ?? outcomes[0]!;
  return { ...best, added: outcomes.reduce((n, o) => n + o.added, 0) };
}

/** Scheduled run: the longest-waiting shipments first, within a time budget. */
export async function syncDue(budgetMs = 80_000, limit = 200) {
  const started = Date.now();
  const db = await getDb();
  const rows = await db.select({ id: shipments.id }).from(shipments).where(and(syncable(), due())).orderBy(sql`${shipments.nextSyncAt} asc nulls first`, asc(shipments.createdAt)).limit(limit);
  const totals = { due: rows.length, processed: 0, eventsAdded: 0, failed: 0 };
  for (const r of rows) {
    if (Date.now() - started > budgetMs) break;
    try {
      const o = await syncShipment(r.id, "cron");
      totals.eventsAdded += o.added;
      if (o.status === "failed") totals.failed++;
    } catch (e) { totals.failed++; console.error("[syncDue]", r.id, e); }
    totals.processed++;
  }
  return totals;
}

/** Applies a verified webhook to every live shipment on that AWB. */
export async function applyWebhook(provider: ProviderId, data: AirlineTracking): Promise<{ shipments: number; added: number }> {
  const db = await getDb();
  const rows = await db.select().from(shipments).where(and(
    isNull(shipments.deletedAt),
    // Airlines reuse AWB numbers after a year or so.
    gt(shipments.bookingDate, new Date(Date.now() - 2 * MAX_AGE_DAYS * DAY).toISOString().slice(0, 10)),
    or(eq(shipments.airlineAwb, data.awb), sql`exists (select 1 from ${shipmentSegments} where ${shipmentSegments.shipmentId} = ${shipments.id} and ${shipmentSegments.airlineAwb} = ${data.awb})`),
  ));
  let added = 0;
  for (const s of rows) {
    const r = await ingestTracking(s, provider, data);
    added += r.added;
    await db.update(shipments).set({ lastSyncedAt: new Date(), syncFailures: 0, nextSyncAt: minutes(config.syncIntervalMinutes) }).where(eq(shipments.id, s.id));
    await db.insert(trackingSyncLogs).values({ shipmentId: s.id, provider, trigger: "webhook", syncStatus: "success", eventsAdded: r.added });
  }
  return { shipments: rows.length, added };
}
