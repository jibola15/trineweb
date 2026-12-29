import { applyWebhook } from "./sync.js";
import type { AirlineTracking, ProviderId } from "./types.js";

const MAX_BYTES = 1_000_000;

/** Verifies the signature over the raw body before parsing anything. A 500 makes the provider retry. */
export async function receiveWebhook(req: Request, provider: ProviderId, verify: (raw: string) => boolean, parse: (body: unknown) => AirlineTracking | null): Promise<Response> {
  const raw = await req.text();
  if (raw.length > MAX_BYTES) return new Response("Payload too large", { status: 413 });
  if (!verify(raw)) return new Response("Invalid signature", { status: 401 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new Response("Invalid JSON", { status: 400 }); }
  try {
    const data = parse(body);
    if (!data) return Response.json({ ok: true, ignored: true });
    return Response.json({ ok: true, ...(await applyWebhook(provider, data)) });
  } catch (e) {
    console.error(`[webhook/${provider}]`, e);
    return new Response("Error", { status: 500 });
  }
}
