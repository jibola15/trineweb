import { z } from "zod";
import { submitEnquiry } from "../src/enquiry/submit.js";
import { checkRateLimit, hashIp } from "../src/ratelimit.js";
import { clientIp, HttpError, json, originAllowed, preflight, readJson } from "../src/http.js";
import { CustomerSchema } from "../src/enquiry/draft.js";

/** Used by the widget when the AI is unavailable: a plain contact form that still creates a referenced enquiry. */
const Body = z.object({
  region: z.enum(["ng", "uk"]).default("ng"),
  conversationId: z.string().uuid().optional(),
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(200).optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  company: z.string().trim().max(160).optional().or(z.literal("")),
  message: z.string().trim().min(5).max(3000),
  consent: z.literal(true),
  website: z.string().max(0).optional(), // honeypot: must stay empty
});

export function OPTIONS(req: Request) { return preflight(req); }

export async function POST(req: Request): Promise<Response> {
  try {
    if (!originAllowed(req)) return json(req, { error: "Origin not allowed" }, 403);
    const parsed = Body.safeParse(await readJson(req, 16_000));
    if (!parsed.success) return json(req, { error: "Please check the form: name, a valid email or phone, a message and consent are required." }, 400);
    const b = parsed.data;
    if (!b.email && !b.phone) return json(req, { error: "Please give an email address or phone number." }, 400);
    const customer = CustomerSchema.safeParse({ full_name: b.full_name, email: b.email || undefined, phone: b.phone || undefined, company: b.company || undefined });
    if (!customer.success) return json(req, { error: "Please check your email address and phone number." }, 400);

    const rl = await checkRateLimit(`form:${hashIp(clientIp(req))}`, 5, 10 * 60_000);
    if (!rl.allowed) return json(req, { error: "Too many submissions. Please try again later or contact us directly." }, 429);

    const result = await submitEnquiry({
      region: b.region, conversationId: undefined, source: "fallback_form",
      draft: { customer: customer.data, additional_comments: b.message },
      reason: "ai_cannot_answer_confidently", quoteRequested: false,
      summary: `Submitted via the Jibz fallback form while the AI assistant was unavailable.${b.conversationId ? ` Chat session ${b.conversationId}.` : ""}\n\nMessage: ${b.message}`,
      recommendedNextAction: "Contact the customer and handle the enquiry.",
    });
    if (!result.submitted) return json(req, { submitted: false, error: "We couldn't submit your enquiry right now. Please call, WhatsApp or email us." }, 503);
    return json(req, { submitted: true, reference: result.reference });
  } catch (e) {
    if (e instanceof HttpError) return json(req, { error: e.message }, e.status);
    console.error("[api/fallback-enquiry]", e);
    return json(req, { submitted: false, error: "Something went wrong." }, 500);
  }
}
