import { parseCargoAiWebhook, verifyCargoAiSignature } from "../../src/tracking/providers/cargoai.js";
import { receiveWebhook } from "../../src/tracking/webhook.js";

/** CargoAi callbacks. "API Key HMAC" must be selected under Settings > Callbacks in the CargoCONNECT portal. */
export const POST = (req: Request) =>
  receiveWebhook(req, "cargoai", (raw) => verifyCargoAiSignature(raw, req.headers.get("cargoai-api-key")), parseCargoAiWebhook);
