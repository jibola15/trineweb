import { parse17TrackWebhook, verify17TrackSignature } from "../../src/tracking/providers/seventeen-track.js";
import { receiveWebhook } from "../../src/tracking/webhook.js";

/** Set this URL as the webhook in the 17TRACK dashboard. */
export const POST = (req: Request) =>
  receiveWebhook(req, "17track", (raw) => verify17TrackSignature(raw, req.headers.get("sign")), parse17TrackWebhook);
