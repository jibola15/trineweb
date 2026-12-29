import { config } from "../../config.js";
import type { airlines } from "../../db/schema.js";
import type { TrackingAdapter } from "../types.js";
import { cargoAi } from "./cargoai.js";
import { directAdapter } from "./direct.js";
import { mockProvider } from "./mock.js";
import { seventeenTrack } from "./seventeen-track.js";

type Airline = Pick<typeof airlines.$inferSelect, "airlineCode" | "trackingProvider" | "isActive">;

/** The adapter for an airline, or null when it is updated manually. New providers are added here. */
export function resolveAdapter(airline: Airline | null | undefined): TrackingAdapter | null {
  if (!airline?.isActive) return null;
  const id = airline.trackingProvider === "default" ? config.trackingProvider : airline.trackingProvider;
  const adapter = id === "17track" ? seventeenTrack : id === "cargoai" ? cargoAi : id === "direct" ? directAdapter(airline.airlineCode) : null;
  if (adapter && !adapter.configured() && config.trackingMock) return mockProvider;
  return adapter;
}

/** Shown in the dashboard's airline list. */
export function integrationStatus(airline: Airline): { state: "live" | "mock" | "not_configured" | "manual" | "inactive"; detail: string } {
  if (!airline.isActive) return { state: "inactive", detail: "Airline is deactivated" };
  const adapter = resolveAdapter(airline);
  if (!adapter) return { state: "manual", detail: "Updated by staff" };
  if (adapter.id === "mock") return { state: "mock", detail: "Development data, not live" };
  return adapter.configured() ? { state: "live", detail: adapter.label } : { state: "not_configured", detail: adapter.setupHint };
}
