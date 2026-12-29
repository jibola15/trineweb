import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

process.env.AI_PROVIDER = "mock";
process.env.DATABASE_URL = "";
process.env.RESEND_API_KEY = "test-key";
process.env.NOTIFY_DG = "dg@example.com";

const { handleChat } = await import("../src/agent/run.js");
const { getDb } = await import("../src/db/client.js");
const t = await import("../src/db/schema.js");

const sent: { to: string[]; subject: string; text: string }[] = [];
let resendFails = false;
const realFetch = globalThis.fetch;
beforeAll(() => {
  globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).startsWith("https://api.resend.com")) {
      if (resendFails) return new Response(JSON.stringify({ message: "down" }), { status: 503 });
      sent.push(JSON.parse(String(init!.body)));
      return new Response(JSON.stringify({ id: `email_${sent.length}` }), { status: 200 });
    }
    return realFetch(url, init);
  }) as typeof fetch;
});
afterEach(() => { resendFails = false; });

const say = (conversationId: string | undefined, message: string) => handleChat({ conversationId, message, region: "ng", ipHash: "test" });
const tool = (name: string, args: unknown) => `/tool ${name} ${JSON.stringify(args)}`;

describe("chat → capture → submit (DG enquiry)", () => {
  it("runs end to end and persists everything", async () => {
    const first = await say(undefined, "Do you handle lithium batteries?");
    expect(first.reply).toMatch(/dg-lithium-batteries/);
    expect(first.options).toEqual(["Get a quote", "Speak to the team"]);
    const id = first.conversationId;

    await say(id, tool("capture_enquiry_details", {
      enquiry_category: "dangerous_goods",
      customer: { full_name: "Ada Obi", email: "Ada@Example.com", phone: "+234 803 000 0000", company: "Obi Labs" },
      cargo: { description: "Lithium ion batteries", physical_state: "solid", gross_weight_kg: 120, number_of_packages: 4, dimensions: "4 x 60x40x40 cm", sds_available: true },
      dangerous_goods: { is_dangerous_goods: "yes", lithium_battery: { chemistry: "lithium_ion", configuration: "standalone", watt_hours_or_lithium_content: "98 Wh" } },
      route: { origin_country: "China", destination_country: "Nigeria", transport_mode: "air" },
      services_required: ["documentation", "air_freight", "customs_clearance"],
    }));
    const calc = await say(id, tool("calculate_shipment_volume", { mode: "air", packages: [{ length_cm: 60, width_cm: 40, height_cm: 40, quantity: 4 }], total_gross_weight_kg: 120 }));
    expect(calc.reply).toMatch(/"volumetric_weight_kg":64/);

    const ok = await say(id, tool("submit_enquiry", { reason: "dg_classification_needs_verification", quote_requested: true, summary: "Lithium battery import CN→NG", recommended_next_action: "Verify classification and quote", preliminary_assessment: "Likely Class 9 per customer description; unverified." }));
    expect(ok.enquiry?.reference).toMatch(/^TRN-NG-\d{2}-000001$/);

    const db = await getDb();
    const [enq] = await db.select().from(t.enquiries).where(eq(t.enquiries.reference, ok.enquiry!.reference));
    expect(enq).toMatchObject({ category: "dangerous_goods", isDangerousGoods: true, quoteRequested: true, status: "escalated", conversationId: id });
    const [dg] = await db.select().from(t.dangerousGoodsDetails).where(eq(t.dangerousGoodsDetails.enquiryId, enq!.id));
    expect(dg!.verificationStatus).toBe("unverified");
    expect(dg!.lithiumBattery).toMatchObject({ watt_hours_or_lithium_content: "98 Wh" });
    const [cargo] = await db.select().from(t.enquiryCargoDetails).where(eq(t.enquiryCargoDetails.enquiryId, enq!.id));
    expect(cargo!.calculation).toMatchObject({ chargeable_weight_kg: 120 });
    const [cust] = await db.select().from(t.customers).where(eq(t.customers.id, enq!.customerId!));
    expect(cust!.email).toBe("ada@example.com");
    expect(cust!.consentAt).toBeNull();
    const [esc] = await db.select().from(t.escalations).where(eq(t.escalations.enquiryId, enq!.id));
    expect(esc!.team).toBe("dg");
    const [mail] = await db.select().from(t.emailNotifications).where(eq(t.emailNotifications.enquiryId, enq!.id));
    expect(mail!.status).toBe("sent");

    const email = sent.at(-1)!;
    expect(email.to).toEqual(["dg@example.com"]);
    expect(email.subject).toContain(ok.enquiry!.reference);
    expect(email.text).toMatch(/AI PRELIMINARY ASSESSMENT \(not verified/);
    expect(email.text).toMatch(/Customer: Do you handle lithium batteries\?/);

    const msgs = await db.select().from(t.conversationMessages).where(eq(t.conversationMessages.conversationId, id));
    expect(msgs.filter((m) => m.role === "user")).toHaveLength(4);
    expect(msgs.some((m) => m.toolName === "submit_enquiry")).toBe(true);
  });

  it("does not submit without a name and contact details", async () => {
    const r = await say(undefined, tool("submit_enquiry", { reason: "formal_quotation_requested", quote_requested: true, summary: "Wants a quote for drums", recommended_next_action: "Prepare quote" }));
    expect(r.reply).toMatch(/full_name is missing/);
    expect(r.enquiry).toBeUndefined();
  });

  it("still confirms when email fails, and queues the email for retry", async () => {
    resendFails = true;
    const a = await say(undefined, tool("capture_enquiry_details", { customer: { full_name: "Bo", phone: "+44 7000 000000" }, enquiry_category: "freight" }));
    const r = await say(a.conversationId, tool("submit_enquiry", { reason: "customer_requested_human", quote_requested: false, summary: "Wants a call back", recommended_next_action: "Call customer" }));
    expect(r.enquiry?.reference).toMatch(/000002$/);
    expect(r.status).toBe("awaiting_human");
    const db = await getDb();
    const failed = await db.select().from(t.emailNotifications).where(eq(t.emailNotifications.status, "failed"));
    expect(failed).toHaveLength(1);
    const [conv] = await db.select().from(t.conversations).where(eq(t.conversations.id, a.conversationId));
    expect(conv!.status).toBe("awaiting_human");
  });

  it("returns the fallback when the AI is unavailable, and keeps the message", async () => {
    const r = await say(undefined, "/fail");
    expect(r.fallback).toBe(true);
    const db = await getDb();
    const msgs = await db.select().from(t.conversationMessages).where(eq(t.conversationMessages.conversationId, r.conversationId));
    expect(msgs.map((m) => m.content)).toContain("/fail");
    const usage = await db.select().from(t.aiUsage).where(eq(t.aiUsage.ok, false));
    expect(usage.length).toBeGreaterThan(0);
  });

  it("enforces the per-conversation message limit", async () => {
    process.env.MAX_MESSAGES_PER_CONVERSATION = "2";
    const a = await say(undefined, "hello");
    await say(a.conversationId, "again");
    const c = await say(a.conversationId, "third");
    expect(c.limitReached).toBe(true);
    delete process.env.MAX_MESSAGES_PER_CONVERSATION;
  });
});
