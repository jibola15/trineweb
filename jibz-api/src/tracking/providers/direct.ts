/**
 * Direct airline APIs. Airlines only grant these under a contract, so none is bundled. To add one, write a
 * DirectAirlineClient from that airline's own documentation and register it here under its two-letter code;
 * then set the airline's provider to "Direct airline API" in the dashboard.
 */
import type { AirlineTracking, TrackingAdapter } from "../types.js";

export interface DirectAirlineClient {
  configured(): boolean;
  fetch(awb: string): Promise<AirlineTracking | null>;
}

const CLIENTS: Record<string, DirectAirlineClient> = {};

export function directAdapter(airlineCode: string): TrackingAdapter {
  const client = CLIENTS[airlineCode];
  return {
    id: "direct",
    label: "Direct airline API",
    setupHint: `No direct integration has been built for ${airlineCode}`,
    configured: () => Boolean(client?.configured()),
    ...(client ? { fetch: (awb: string) => client.fetch(awb) } : {}),
  };
}
