import { z } from "zod";
import { config } from "../src/config.js";
import { handleChat } from "../src/agent/run.js";
import { checkRateLimit, hashIp } from "../src/ratelimit.js";
import { clientIp, HttpError, json, originAllowed, preflight, readJson } from "../src/http.js";

const Body = z.object({
  conversationId: z.string().max(64).nullish(),
  message: z.string().trim().min(1),
  region: z.enum(["ng", "uk"]).default("ng"),
  pageUrl: z.string().max(500).nullish(),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) })).max(40).optional(),
});

export function OPTIONS(req: Request) { return preflight(req); }

export async function POST(req: Request): Promise<Response> {
  try {
    if (!originAllowed(req)) return json(req, { error: "Origin not allowed" }, 403);
    const parsed = Body.safeParse(await readJson(req));
    if (!parsed.success) return json(req, { error: "Invalid request" }, 400);
    const b = parsed.data;
    if (b.message.length > config.maxMessageChars) return json(req, { error: `Messages are limited to ${config.maxMessageChars} characters.` }, 400);

    const ipHash = hashIp(clientIp(req));
    const rl = await checkRateLimit(`chat:${ipHash}`, config.rateLimitPerMinute);
    if (!rl.allowed) return json(req, { error: "You're sending messages too quickly. Please wait a minute and try again." }, 429, { "Retry-After": "60" });

    const out = await handleChat({ conversationId: b.conversationId ?? undefined, message: b.message, region: b.region, pageUrl: b.pageUrl ?? undefined, ipHash, userAgent: req.headers.get("user-agent") ?? undefined, clientHistory: b.history });
    return json(req, out);
  } catch (e) {
    if (e instanceof HttpError) return json(req, { error: e.message }, e.status);
    console.error("[api/chat]", e);
    return json(req, { error: "Something went wrong.", fallback: true, reply: config.fallbackMessage }, 500);
  }
}
