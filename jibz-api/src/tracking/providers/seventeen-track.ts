/**
 * 17TRACK Air Cargo API 2.0 — https://plus.17track.net/docs/guides/air-cargo/overview
 * Register an AWB once, then read it with gettrackinfo or receive AWB_UPDATED webhooks.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { config } from "../../config.js";
import { postJson } from "../request.js";
import { ProviderError, type AirlineLeg, type AirlineTracking, type TrackingAdapter } from "../types.js";

const BASE = "https://api.17track.net/awb/v2";
const ALREADY_REGISTERED = -18019603;
const NOT_REGISTERED = -18019604;

const str = z.string().nullish();
const TrackInfo = z.object({
  shipment: z.object({
    latest_status: z.object({ status: str }).nullish(),
    awb_info: z.object({ origin_iata: str, destination_iata: str }).nullish(),
    awb_transport_infos: z.array(z.object({
      flight_no: str, std: str, sta: str, etd: str, eta: str, atd: str, ata: str, origin_iata: str, destination_iata: str,
    })).nullish(),
    awb_tracking_infos: z.array(z.object({
      flight_no: str, status_code: str, description: str, date: str, planned: z.boolean().nullish(), station: str,
      pieces: z.union([z.string(), z.number()]).nullish(),
    })).nullish(),
  }).nullish(),
});
const Envelope = z.object({
  code: z.number(),
  data: z.object({
    accepted: z.array(z.object({ number: z.string(), track_info: TrackInfo.nullish() })).nullish(),
    rejected: z.array(z.object({ number: str, error: z.object({ code: z.number(), message: str }) })).nullish(),
  }).nullish(),
});

async function call(path: string, awb: string) {
  const res = await postJson("17TRACK", `${BASE}/${path}`, { "17token": config.track17ApiKey }, [{ number: awb }]);
  const parsed = Envelope.safeParse(res.body);
  if (!parsed.success) throw new ProviderError(`17TRACK returned an unexpected response (HTTP ${res.status})`, false);
  if (parsed.data.code !== 0) throw new ProviderError(`17TRACK error ${parsed.data.code}`, false);
  return { accepted: parsed.data.data?.accepted?.[0], error: parsed.data.data?.rejected?.[0]?.error };
}

export function normalize17Track(awb: string, info: z.infer<typeof TrackInfo> | null | undefined): AirlineTracking | null {
  const s = info?.shipment;
  if (!s) return null;
  const events = (s.awb_tracking_infos ?? [])
    .filter((e) => !e.planned && e.status_code && e.date)
    .map((e) => ({
      code: e.status_code!.toUpperCase(), description: e.description ?? undefined, station: e.station ?? undefined,
      at: e.date!, flight: e.flight_no ?? undefined, pieces: e.pieces?.toString(),
    }));
  const legs = (s.awb_transport_infos ?? [])
    .filter((l) => l.origin_iata && l.destination_iata)
    .map((l): AirlineLeg => ({
      flight: l.flight_no ?? undefined, origin: l.origin_iata!, destination: l.destination_iata!,
      departure: l.atd || l.etd || l.std || undefined, departureActual: Boolean(l.atd),
      arrival: l.ata || l.eta || l.sta || undefined, arrivalActual: Boolean(l.ata),
    }));
  if (!events.length && !legs.length) return null;
  return { awb, origin: s.awb_info?.origin_iata ?? undefined, destination: s.awb_info?.destination_iata ?? undefined, events, legs };
}

export const seventeenTrack: TrackingAdapter = {
  id: "17track",
  label: "17TRACK Air Cargo",
  setupHint: "Set TRACK17_API_KEY (the account must be approved for the Air Cargo API)",
  configured: () => Boolean(config.track17ApiKey),
  async register(awb) {
    const { error } = await call("register", awb);
    if (error && error.code !== ALREADY_REGISTERED) throw new ProviderError(`17TRACK: ${error.message ?? "registration refused"} (${error.code})`, false);
  },
  async fetch(awb) {
    const { accepted, error } = await call("gettrackinfo", awb);
    if (error) throw new ProviderError(`17TRACK: ${error.message ?? "lookup refused"} (${error.code})`, false, error.code === NOT_REGISTERED ? "not_registered" : undefined);
    return normalize17Track(awb, accepted?.track_info);
  },
};

/** Webhook signature: SHA-256 hex of `${rawBody}/${apiKey}` in the "sign" header. */
export function verify17TrackSignature(rawBody: string, sign: string | null, apiKey = config.track17ApiKey): boolean {
  if (!apiKey || !sign) return false;
  const expected = Buffer.from(createHash("sha256").update(`${rawBody}/${apiKey}`).digest("hex"));
  const given = Buffer.from(sign.toLowerCase());
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const Webhook = z.object({ event: z.string(), data: z.object({ number: z.string(), track_info: TrackInfo.nullish() }) });

/** Null for events that carry no tracking data (AWB_STOPPED, test pushes). */
export function parse17TrackWebhook(body: unknown): AirlineTracking | null {
  const p = Webhook.safeParse(body);
  return p.success && p.data.event === "AWB_UPDATED" ? normalize17Track(p.data.data.number, p.data.data.track_info) : null;
}
