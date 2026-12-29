/**
 * CargoAi Track & Trace — https://cargoai.readme.io/reference/track-and-trace
 * Subscription only: CargoAi documents no "look up this AWB now" endpoint, so all data arrives by webhook.
 * Every subscribe call is billed, and a subscription lasts 21 days.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { config } from "../../config.js";
import { postJson } from "../request.js";
import { ProviderError, type AirlineLeg, type AirlineTracking, type TrackingAdapter } from "../types.js";

const BASE = "https://api.cargoai.co/solutions";

export const cargoAi: TrackingAdapter = {
  id: "cargoai",
  label: "CargoAi Track & Trace",
  setupHint: "Set CARGOAI_API_KEY and PUBLIC_API_URL, and choose “API Key HMAC” callback authentication in the CargoCONNECT portal",
  configured: () => Boolean(config.cargoaiApiKey && config.publicApiUrl),
  registrationDays: 21,
  async register(awb) {
    const res = await postJson("CargoAi", `${BASE}/track/subscribe`, { "x-api-key": config.cargoaiApiKey }, { awb, url: `${config.publicApiUrl}/api/webhooks/cargoai` });
    if (res.status !== 200) {
      const error = (res.body as { error?: unknown } | null)?.error;
      throw new ProviderError(`CargoAi: ${typeof error === "string" ? error : "subscription refused"} (HTTP ${res.status})`, false);
    }
  },
};

/** "API Key HMAC" callbacks: Base64 HMAC-SHA256 of the raw body, keyed with the API key, in the "cargoai-api-key" header. */
export function verifyCargoAiSignature(rawBody: string, header: string | null, apiKey = config.cargoaiApiKey): boolean {
  if (!apiKey || !header) return false;
  const expected = createHmac("sha256", apiKey).update(rawBody).digest();
  const given = Buffer.from(header, "base64");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const str = z.string().nullish();
const Flight = z.object({
  number: str, origin: str, destination: str,
  actualDeparture: str, actualArrival: str, scheduledDeparture: str, scheduledArrival: str, estimatedDeparture: str, estimatedArrival: str,
});
const Webhook = z.object({
  awb: z.string(), origin: str, destination: str,
  events: z.array(z.object({
    code: str, eventDate: str, eventLocation: str, isPlanned: z.boolean().nullish(), isPredicted: z.boolean().nullish(),
    description: str, pieces: z.union([z.string(), z.number()]).nullish(), flight: Flight.nullish().catch(null),
  })).nullish(),
});

export function parseCargoAiWebhook(body: unknown): AirlineTracking | null {
  const p = Webhook.safeParse(body);
  if (!p.success) return null;
  const all = p.data.events ?? [];
  const legs = new Map<string, AirlineLeg>();
  for (const { flight: f } of all) {
    if (!f?.origin || !f.destination) continue;
    legs.set(`${f.number}|${f.origin}|${f.destination}`, {
      flight: f.number ?? undefined, origin: f.origin, destination: f.destination,
      departure: f.actualDeparture || f.estimatedDeparture || f.scheduledDeparture || undefined, departureActual: Boolean(f.actualDeparture),
      arrival: f.actualArrival || f.estimatedArrival || f.scheduledArrival || undefined, arrivalActual: Boolean(f.actualArrival),
    });
  }
  const events = all.filter((e) => !e.isPlanned && !e.isPredicted && e.code && e.eventDate).map((e) => ({
    code: e.code!.toUpperCase(), description: e.description ?? undefined, station: e.eventLocation ?? undefined,
    at: e.eventDate!, flight: e.flight?.number ?? undefined, pieces: e.pieces?.toString(),
  }));
  return { awb: p.data.awb, origin: p.data.origin ?? undefined, destination: p.data.destination ?? undefined, events, legs: [...legs.values()] };
}
