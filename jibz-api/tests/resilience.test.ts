import { describe, expect, it, vi } from "vitest";

process.env.RESEND_API_KEY = "test-key";
vi.mock("../src/db/client.js", () => ({ getDb: async () => { throw new Error("database down"); } }));

const { submitEnquiry } = await import("../src/enquiry/submit.js");
const { checkRateLimit } = await import("../src/ratelimit.js");

const input = { region: "uk" as const, draft: { customer: { full_name: "Cy", email: "cy@example.com" } }, reason: "formal_quotation_requested" as const, quoteRequested: true, summary: "Quote please", recommendedNextAction: "Quote", source: "chat" as const };

describe("database outage", () => {
  it("emails the team with a fallback reference so the enquiry is not lost", async () => {
    const bodies: string[] = [];
    globalThis.fetch = vi.fn(async (_u, init?: RequestInit) => { bodies.push(String(init!.body)); return new Response(JSON.stringify({ id: "e1" }), { status: 200 }); }) as typeof fetch;
    const r = await submitEnquiry(input);
    expect(r).toMatchObject({ submitted: true, saved: false, emailed: true });
    expect(r.reference).toMatch(/^TRN-UK-\d{2}-X[0-9A-F]{6}$/);
    expect(bodies[0]).toMatch(/could NOT be saved to the database/);
  });
  it("reports failure when neither database nor email works", async () => {
    globalThis.fetch = vi.fn(async () => new Response("{}", { status: 500 })) as typeof fetch;
    const r = await submitEnquiry(input);
    expect(r.submitted).toBe(false);
    expect(r.reference).toBeUndefined();
  });
  it("rate limiter falls back to memory", async () => {
    for (let i = 0; i < 3; i++) await checkRateLimit("k", 3);
    expect((await checkRateLimit("k", 3)).allowed).toBe(false);
  });
});
