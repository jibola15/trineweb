/** DEVELOPMENT ONLY (TRACKING_MOCK=true, never in production). Simulated data, stored with source "mock". */
import type { AirlineTracking, TrackingAdapter } from "../types.js";

export const mockProvider: TrackingAdapter = {
  id: "mock",
  label: "Mock (development data)",
  setupHint: "",
  configured: () => true,
  async register() { /* nothing to do */ },
  async fetch(awb): Promise<AirlineTracking | null> {
    if (awb.endsWith("0")) return null; // lets you see the "no airline data yet" state
    const day = (n: number, time: string) => `${new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)}T${time}:00`;
    return {
      awb, origin: "LOS", destination: "LHR",
      events: [
        { code: "RCS", station: "LOS", at: `${day(-3, "10:15")}+01:00`, pieces: "4" },
        { code: "MAN", station: "LOS", at: `${day(-2, "18:40")}+01:00`, flight: "TK626", pieces: "4" },
        { code: "DEP", station: "LOS", at: `${day(-2, "22:05")}+01:00`, flight: "TK626", pieces: "4" },
        { code: "RCF", station: "IST", at: `${day(-1, "09:30")}+03:00`, flight: "TK626", pieces: "4" },
      ],
      legs: [
        { flight: "TK626", origin: "LOS", destination: "IST", departure: `${day(-2, "22:05")}+01:00`, departureActual: true, arrival: `${day(-1, "07:10")}+03:00`, arrivalActual: true },
        { flight: "TK1979", origin: "IST", destination: "LHR", departure: `${day(1, "08:00")}+03:00`, departureActual: false, arrival: `${day(1, "10:10")}+00:00`, arrivalActual: false },
      ],
    };
  },
};
