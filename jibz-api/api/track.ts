import { waitUntil } from "@vercel/functions";
import { z } from "zod";
import { config } from "../src/config.js";
import { clientIp, HttpError, json, originAllowed, preflight, readJson } from "../src/http.js";
import { checkRateLimit, hashIp } from "../src/ratelimit.js";
import { awbSearchEnabled } from "../src/settings.js";
import { isIataAwb, normalizeAwb } from "../src/shipments/awb.js";
import { ENQUIRY_REFERENCE, normalizeTrackingNumber, TRACKING_NUMBER } from "../src/shipments/numbers.js";
import { findByAwb, findByTrackingNumber, publicShipment } from "../src/shipments/public-view.js";
import { isStale, syncShipment } from "../src/tracking/sync.js";

const Body = z.object({ number: z.string().trim().min(1).max(60) });
/** How long a customer waits for fresh airline data before seeing what is already stored. */
const REFRESH_WAIT_MS = 4_000;

export function OPTIONS(req: Request) { return preflight(req); }

export async function POST(req: Request): Promise<Response> {
  try {
    if (!originAllowed(req)) return json(req, { error: "Origin not allowed" }, 403);
    const ip = hashIp(clientIp(req));
    if (!(await checkRateLimit(`track:${ip}`, config.trackRateLimitPerMinute)).allowed) {
      return json(req, { code: "rate_limited", error: "Too many searches. Please wait a minute and try again." }, 429, { "Retry-After": "60" });
    }
    const parsed = Body.safeParse(await readJson(req, 2_000));
    if (!parsed.success) return json(req, { code: "invalid", error: "Please enter your tracking number." }, 400);

    const number = normalizeTrackingNumber(parsed.data.number);
    const awb = normalizeAwb(parsed.data.number);
    let shipment;
    if (TRACKING_NUMBER.test(number)) shipment = await findByTrackingNumber(number);
    else if (ENQUIRY_REFERENCE.test(number)) {
      return json(req, { code: "enquiry_reference", error: "That is an enquiry reference, not a tracking number. Tracking numbers look like TRN-202612-00001 and are issued when your shipment is booked." }, 400);
    } else if (isIataAwb(awb) && (await awbSearchEnabled())) {
      const found = await findByAwb(awb);
      if (found.ambiguous) return json(req, { code: "ambiguous", error: "This air waybill covers more than one shipment. Please use your Trine tracking number." }, 409);
      shipment = found.shipment;
    } else return json(req, { code: "invalid", error: "That does not look like a Trine tracking number. It should look like TRN-202612-00001." }, 400);

    if (!shipment) {
      // Tracking numbers are sequential, so guessing is limited more tightly than normal use.
      if (!(await checkRateLimit(`track-miss:${ip}`, 20, 60 * 60_000)).allowed) {
        return json(req, { code: "rate_limited", error: "Too many unsuccessful searches. Please try again later or contact us." }, 429, { "Retry-After": "3600" });
      }
      return json(req, { code: "not_found", error: "We could not find a shipment with that number. Please check it and try again, or contact us." }, 404);
    }

    if (isStale(shipment)) {
      const sync = syncShipment(shipment.id, "customer").catch((e) => console.error("[api/track] sync", e));
      waitUntil(sync);
      await Promise.race([sync, new Promise((r) => setTimeout(r, REFRESH_WAIT_MS))]);
      shipment = (await findByTrackingNumber(shipment.trackingNumber)) ?? shipment;
    }
    return json(req, { shipment: await publicShipment(shipment) });
  } catch (e) {
    if (e instanceof HttpError) return json(req, { code: "invalid", error: e.message }, e.status);
    console.error("[api/track]", e);
    return json(req, { code: "unavailable", error: "Tracking is temporarily unavailable. Please try again shortly or contact us." }, 500);
  }
}
