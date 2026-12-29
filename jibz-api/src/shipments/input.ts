import { z } from "zod";
import { shipmentStatus, shipmentType } from "../db/schema.js";

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToNull, schema.nullish());
const text = (max: number) => z.string().trim().min(1).max(max);
const day = z.iso.date();
const airport = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a three-letter airport code");

const fields = {
  customerName: text(160),
  customerCompany: optional(text(160)),
  customerEmail: optional(z.string().trim().toLowerCase().pipe(z.email())),
  customerPhone: optional(z.string().trim().regex(/^[+\d][\d\s().-]{5,28}$/, "Enter a valid phone number")),
  customerReference: optional(text(80)),
  airlineId: optional(z.uuid()),
  airlineAwb: optional(text(40)),
  houseAwb: optional(text(40)),
  shipmentType: z.enum(shipmentType.enumValues),
  originCountry: text(80),
  origin: text(120),
  originAirport: optional(airport),
  destinationCountry: text(80),
  destination: text(120),
  destinationAirport: optional(airport),
  bookingDate: day,
  estimatedArrival: optional(day),
  description: optional(text(2000)),
  internalNotes: optional(text(5000)),
  notifyCustomer: z.boolean().default(true),
};

const datesInOrder = (v: { bookingDate: string; estimatedArrival?: string | null }) => !v.estimatedArrival || v.estimatedArrival >= v.bookingDate;
const datesMessage = { message: "Estimated arrival cannot be before the booking date", path: ["estimatedArrival"] };

export const CreateShipment = z.object({ ...fields, currentStatus: z.enum(shipmentStatus.enumValues).default("booking_confirmed") }).refine(datesInOrder, datesMessage);
/** Status is not here on purpose: it only changes through tracking events, so history always explains it. */
export const UpdateShipment = z.object(fields).refine(datesInOrder, datesMessage);
export type ShipmentFields = z.infer<typeof UpdateShipment>;

export const ManualEvent = z.object({
  status: z.enum(shipmentStatus.enumValues),
  location: optional(text(120)),
  date: day,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time as HH:MM"),
  utcOffset: z.string().regex(/^[+-](0\d|1[0-4]):(00|30|45)$/).default("+01:00"),
  remarks: optional(text(1000)),
  customerVisible: z.boolean().default(true),
});

export const Segment = z.object({
  airlineId: optional(z.uuid()),
  airlineAwb: optional(text(40)),
  origin: text(80),
  destination: text(80),
  flightNumber: optional(z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,3}\s?\d{1,4}[A-Z]?$/, "Enter a flight number such as TK626")),
  departureDate: optional(z.iso.datetime({ offset: true })),
  arrivalDate: optional(z.iso.datetime({ offset: true })),
  segmentStatus: z.enum(["planned", "departed", "arrived", "cancelled"]).default("planned"),
}).refine((v) => !v.departureDate || !v.arrivalDate || new Date(v.arrivalDate) >= new Date(v.departureDate), { message: "Arrival cannot be before departure", path: ["arrivalDate"] });

export const ShipmentFilters = z.object({
  q: z.string().trim().max(100).optional(),
  trackingNumber: z.string().trim().max(40).optional(),
  customer: z.string().trim().max(100).optional(),
  airlineId: z.uuid().optional(),
  status: z.enum(shipmentStatus.enumValues).optional(),
  origin: z.string().trim().max(100).optional(),
  destination: z.string().trim().max(100).optional(),
  bookedFrom: day.optional(),
  bookedTo: day.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
