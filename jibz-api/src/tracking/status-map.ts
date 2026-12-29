import type { ShipmentStatus } from "../shipments/status.js";
import { airportName } from "../shipments/airports.js";
import type { AirlineEvent } from "./types.js";

/** Where the shipment starts and ends, as IATA airport codes. */
export interface Route { origin?: string | null; destination?: string | null }

/** Codes some airlines use for a standard IATA Cargo-IMP status. */
const ALIASES: Record<string, string> = { ACC: "RCS", SCW: "FOH", AWR: "FWB", ARV: "ARR", TRA: "DEP", CLD: "PRE", CLC: "CCD", DDL: "AWD" };

const TITLES: Record<string, string> = {
  BKD: "Booking confirmed with the airline", FWB: "Electronic air waybill received", FOH: "Freight on hand at the airline",
  RCS: "Shipment received by the airline", PRE: "Shipment prepared for loading", MAN: "Shipment manifested",
  DEP: "Departed", ARR: "Arrived", RCF: "Shipment received at airport", AWD: "Arrival documents delivered",
  NFD: "Consignee notified of arrival", DLV: "Delivered", CNL: "Booking cancelled by the airline", CUS: "Customs inspection",
  CCD: "Cleared by customs", RCT: "Received from another airline", TFD: "Transferred to another airline", OFF: "Shipment offloaded",
  DIS: "Discrepancy reported by the airline", SOH: "Shipment on hold", TPL: "Temperature reading logged", PDD: "Customs pre-declaration completed",
};

/**
 * Converts an airline status code into a Trine status. Null means the message is worth showing but does not change
 * the status. When the route is unknown, arrivals stay "In Transit" rather than claiming the wrong milestone.
 */
export function mapStatus(event: AirlineEvent, route: Route): ShipmentStatus | null {
  const at = event.station?.toUpperCase();
  const atOrigin = Boolean(at) && at === route.origin?.toUpperCase();
  const atDestination = Boolean(at) && at === route.destination?.toUpperCase();
  const awayFromDestination = Boolean(at && route.destination) && !atDestination;
  switch (ALIASES[event.code] ?? event.code) {
    case "BKD": return "booking_confirmed";
    case "FOH": case "RCS": return at && route.origin && !atOrigin ? "arrived_transit_hub" : "shipment_received";
    case "PRE": case "MAN": return atOrigin || !at || !route.origin ? "ready_for_dispatch" : "in_transit";
    case "DEP": return atOrigin ? "departed_origin" : "in_transit";
    case "ARR": case "RCF": return atDestination ? "arrived_destination" : awayFromDestination ? "arrived_transit_hub" : "in_transit";
    case "RCT": case "TFD": return "arrived_transit_hub";
    case "CUS": case "CCD": return "customs_clearance";
    case "NFD": return awayFromDestination ? null : "ready_for_collection";
    // On connecting AWBs the first airline "delivers" to the next one at the hub.
    case "DLV": return awayFromDestination ? "arrived_transit_hub" : "delivered";
    case "OFF": return "delayed";
    case "DIS": case "SOH": return "exception";
    case "CNL": return "cancelled";
    default: return null;
  }
}

export function describeEvent(e: AirlineEvent): string {
  const title = TITLES[ALIASES[e.code] ?? e.code] ?? e.description ?? `Airline update (${e.code})`;
  const flight = e.flight ? ` · Flight ${e.flight}` : "";
  return `${title}${flight}`;
}

export const eventLocation = (e: AirlineEvent) => (e.station ? airportName(e.station.toUpperCase()) : null);
export const canonicalCode = (code: string) => ALIASES[code] ?? code;
