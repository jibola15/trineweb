import { config } from "../../src/config.js";
import { syncDue } from "../../src/tracking/sync.js";

/** Refreshes shipments that are due. Runs daily on Vercel Cron; any scheduler with the secret may call it more often. */
export async function GET(req: Request): Promise<Response> {
  if (!config.cronSecret || req.headers.get("authorization") !== `Bearer ${config.cronSecret}`) return new Response("Unauthorized", { status: 401 });
  return Response.json(await syncDue());
}
