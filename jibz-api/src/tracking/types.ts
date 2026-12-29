import type { TrackingSource } from "../shipments/status.js";

export type ProviderId = Exclude<TrackingSource, "manual">;

/** One airline message, normalised. Codes are IATA Cargo-IMP status codes (DEP, ARR, DLV …). */
export interface AirlineEvent {
  code: string;
  description?: string;
  /** Airport IATA code. */
  station?: string;
  /** ISO 8601, with the airport's UTC offset where the airline gives one. */
  at: string;
  flight?: string;
  pieces?: string;
}

/** One flight leg. Planned times live here, never in events. */
export interface AirlineLeg {
  flight?: string;
  origin: string;
  destination: string;
  departure?: string;
  departureActual: boolean;
  arrival?: string;
  arrivalActual: boolean;
}

export interface AirlineTracking {
  awb: string;
  origin?: string;
  destination?: string;
  /** Confirmed events only: adapters must drop anything the airline marks as planned. */
  events: AirlineEvent[];
  legs: AirlineLeg[];
}

export interface TrackingAdapter {
  id: ProviderId;
  label: string;
  configured(): boolean;
  /** What is missing, for the admin dashboard. */
  setupHint: string;
  /** Starts tracking an AWB with the provider. Called once per AWB per registration period, as it usually costs credits. */
  register?(awb: string): Promise<void>;
  registrationDays?: number;
  /** Reads the latest data. Absent when the provider only pushes updates by webhook. */
  fetch?(awb: string): Promise<AirlineTracking | null>;
}

export class ProviderError extends Error {
  constructor(message: string, readonly retryable: boolean, readonly code?: "not_registered") { super(message); }
}
