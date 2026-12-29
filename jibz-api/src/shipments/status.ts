import type { shipmentStatus, shipmentType, trackingSource } from "../db/schema.js";

export type ShipmentStatus = (typeof shipmentStatus.enumValues)[number];
export type ShipmentType = (typeof shipmentType.enumValues)[number];
export type TrackingSource = (typeof trackingSource.enumValues)[number];

export const STATUS_LABELS: Record<ShipmentStatus, string> = {
  booking_confirmed: "Booking Confirmed",
  shipment_received: "Shipment Received",
  processing: "Processing",
  ready_for_dispatch: "Ready for Dispatch",
  departed_origin: "Departed Origin",
  in_transit: "In Transit",
  arrived_transit_hub: "Arrived at Transit Hub",
  arrived_destination: "Arrived at Destination",
  customs_clearance: "Customs Clearance",
  ready_for_collection: "Ready for Collection",
  delivered: "Delivered",
  delayed: "Delayed",
  exception: "Shipment Exception",
  cancelled: "Cancelled",
};

/** The normal journey, in order. Delayed, exception and cancelled sit outside it. */
export const JOURNEY: ShipmentStatus[] = [
  "booking_confirmed", "shipment_received", "processing", "ready_for_dispatch", "departed_origin", "in_transit",
  "arrived_transit_hub", "arrived_destination", "customs_clearance", "ready_for_collection", "delivered",
];

/** Position in the journey, or -1 for statuses outside it. */
export const journeyRank = (s: ShipmentStatus) => JOURNEY.indexOf(s);

/** No more airline updates are expected. */
export const FINAL_STATUSES: ShipmentStatus[] = ["delivered", "cancelled"];
export const isFinal = (s: ShipmentStatus) => FINAL_STATUSES.includes(s);

export const SHIPMENT_TYPE_LABELS: Record<ShipmentType, string> = {
  air_freight: "Air Freight",
  ocean_freight: "Ocean Freight",
  road_freight: "Road Freight",
  dangerous_goods: "Dangerous Goods",
  other: "Other",
};
