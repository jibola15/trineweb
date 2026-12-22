import { sql } from "drizzle-orm";
import { config } from "../src/config.js";
import { getDb } from "../src/db/client.js";
import { json } from "../src/http.js";

/** Liveness + configuration check. Never returns secrets, only whether they are set. */
export async function GET(req: Request): Promise<Response> {
  let database = "ok";
  try { const db = await getDb(); await db.execute(sql`select 1`); } catch (e) { database = `error: ${(e as Error).message.slice(0, 120)}`; }
  return json(req, {
    ok: database === "ok",
    database,
    ai: { provider: config.aiProvider, model: config.aiProvider === "gemini" ? config.geminiModel : "mock", fallbackModels: config.aiProvider === "gemini" ? config.geminiFallbackModels : [], apiKeySet: Boolean(config.geminiApiKey) },
    email: { resendKeySet: Boolean(config.resendApiKey) },
  });
}
