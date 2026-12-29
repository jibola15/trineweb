import { createHash } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

// Runs in "production" mode against an in-memory database, so test-shipment and mock shortcuts are off.
Object.assign(process.env, {
  DATABASE_URL: "", VERCEL_ENV: "production", RESEND_API_KEY: "test", TRACK17_API_KEY: "key17", TRACKING_PROVIDER: "17track",
  TRACKING_MOCK: "true", CRON_SECRET: "cron", TRACK_RATE_LIMIT_PER_MINUTE: "1000", ALLOWED_ORIGINS: "https://trinelogistics.com",
});

const { getDb } = await import("../src/db/client.js");
const t = await import("../src/db/schema.js");
const { hashPassword } = await import("../src/admin/password.js");
const { handleAdmin } = await import("../src/admin/handler.js");
const { currentPeriod, nextTrackingNumber } = await import("../src/shipments/numbers.js");
const { POST: track } = await import("../api/track.js");
const { POST: hook17 } = await import("../api/webhooks/17track.js");
const { GET: cron } = await import("../api/cron/sync-tracking.js");

const ORIGIN = "https://api.test";
const emails: { to: string[]; subject: string; text: string }[] = [];
const calls: string[] = [];
let provider: (path: string, awb: string) => Response;
let cookie = "";

const ok = (accepted: unknown[], rejected: unknown[] = []) => Response.json({ code: 0, data: { accepted, rejected } });
const iso = (daysAgo: number, time: string) => `${new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10)}T${time}:00+00:00`;
const airlineData = (events: [string, string, string][]) => ({ shipment: {
  awb_info: { origin_iata: "LOS", destination_iata: "LHR" },
  awb_tracking_infos: events.map(([status_code, station, date]) => ({ status_code, station, date, planned: false, flight_no: "TK626", pieces: "4" })),
  awb_transport_infos: [{ flight_no: "TK1979", origin_iata: "IST", destination_iata: "LHR", etd: "2099-01-01T08:00:00+03:00", eta: "2099-01-01T10:00:00+00:00" }],
} });

async function admin(method: string, path: string, body?: unknown, opts: { cookie?: string; origin?: string } = {}) {
  const res = await handleAdmin(new Request(`${ORIGIN}/api/admin${path}`, {
    method, headers: { host: "api.test", origin: opts.origin ?? ORIGIN, cookie: opts.cookie ?? cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
  }));
  return { status: res.status, body: await res.json() as any, headers: res.headers };
}
async function search(number: string, ip = "1.1.1.1") {
  const res = await track(new Request(`${ORIGIN}/api/track`, { method: "POST", headers: { origin: "https://trinelogistics.com", "x-forwarded-for": ip }, body: JSON.stringify({ number }) }));
  return { status: res.status, body: await res.json() as any };
}
const login = async (email: string) => (await admin("POST", "/login", { email, password: "a-long-password" }, { cookie: "" })).headers.get("set-cookie")!.split(";")[0]!;

let turkish: string;
const input = (over = {}) => ({
  customerName: "Ada Obi", customerEmail: "ada@example.com", customerPhone: "+234 803 000 0000", customerCompany: "", airlineId: turkish, airlineAwb: "23512345675",
  shipmentType: "air_freight", originCountry: "Nigeria", origin: "Lagos (LOS)", destinationCountry: "United Kingdom", destination: "London (LHR)", originAirport: "los", destinationAirport: "LHR",
  bookingDate: new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10), estimatedArrival: "", description: "Machine parts", internalNotes: "SECRET-NOTE margin 20%", ...over,
});
const create = async (over = {}) => { const r = await admin("POST", "/shipments", input(over)); expect(r.body.error).toBeUndefined(); return r.body.shipment; };

beforeAll(async () => {
  globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith("https://api.resend.com")) { emails.push(JSON.parse(String(init!.body))); return Response.json({ id: "e" }); }
    if (u.startsWith("https://api.17track.net/awb/v2/")) {
      expect((init!.headers as Record<string, string>)["17token"]).toBe("key17");
      const path = u.split("/").at(-1)!; const awb = JSON.parse(String(init!.body))[0].number;
      calls.push(`${path}:${awb}`);
      return provider(path, awb);
    }
    throw new Error(`Unexpected request to ${u}`);
  }) as typeof fetch;
  const db = await getDb();
  const passwordHash = await hashPassword("a-long-password");
  await db.insert(t.adminUsers).values((["admin", "staff", "viewer"] as const).map((role) => ({ email: `${role}@trine.test`, name: role, role, passwordHash })));
  turkish = (await db.select().from(t.airlines).where(eq(t.airlines.airlineCode, "TK")))[0]!.id;
  cookie = await login("admin@trine.test");
});
beforeEach(() => { emails.length = 0; calls.length = 0; provider = (path, awb) => ok([{ number: awb, ...(path === "gettrackinfo" ? { track_info: null } : {}) }]); });

describe("authentication", () => {
  it("protects every admin route and refuses other origins", async () => {
    for (const [m, p] of [["GET", "/shipments"], ["POST", "/shipments"], ["GET", "/airlines"], ["GET", "/users"], ["GET", "/settings"], ["GET", "/me"]] as const) {
      expect((await admin(m, p, m === "POST" ? {} : undefined, { cookie: "" })).status).toBe(401);
    }
    expect((await admin("GET", "/me", undefined, { cookie: "trine_admin=forged-token-value-1234567890" })).status).toBe(401);
    expect((await admin("POST", "/shipments", input(), { origin: "https://evil.test" })).status).toBe(403);
    expect((await admin("POST", "/login", { email: "admin@trine.test", password: "nope" }, { cookie: "" })).status).toBe(401);
  });
  it("enforces roles", async () => {
    const [staff, viewer] = [await login("staff@trine.test"), await login("viewer@trine.test")];
    const s = await create({ airlineAwb: "" });
    expect((await admin("GET", "/shipments", undefined, { cookie: viewer })).status).toBe(200);
    expect((await admin("POST", "/shipments", input(), { cookie: viewer })).status).toBe(403);
    expect((await admin("DELETE", `/shipments/${s.id}`, { confirm: s.trackingNumber, reason: "test" }, { cookie: staff })).status).toBe(403);
    expect((await admin("GET", "/users", undefined, { cookie: staff })).status).toBe(403);
  });
  it("resets a forgotten password with a link that works once", async () => {
    const anon = { cookie: "" };
    const db = await getDb();
    await db.insert(t.adminUsers).values((["forgot", "gone"] as const).map((n) => ({ email: `${n}@trine.test`, name: n, role: "staff" as const, passwordHash: "scrypt$x", isActive: n !== "gone" })));
    const [u] = await db.update(t.adminUsers).set({ passwordHash: await hashPassword("a-long-password") }).where(eq(t.adminUsers.email, "forgot@trine.test")).returning();
    const session = await login("forgot@trine.test");

    // Unknown and deactivated accounts get the same answer but no email.
    for (const email of ["nobody@trine.test", "gone@trine.test"]) expect(await admin("POST", "/forgot-password", { email }, anon)).toMatchObject({ status: 200, body: { ok: true } });
    expect(await admin("POST", "/forgot-password", { email: "Forgot@trine.test" }, anon)).toMatchObject({ status: 200, body: { ok: true } });
    await vi.waitFor(() => expect(emails).toHaveLength(1));
    expect(emails[0]!.to).toEqual(["forgot@trine.test"]);
    const token = /https:\/\/trinelogistics\.com\/admin#\/reset-password\?token=(\S+)/.exec(emails[0]!.text)![1]!;

    const reset = (tok: string, password = "a-brand-new-password") => admin("POST", "/reset-password", { token: tok, password }, anon);
    const [id, expires, sig] = token.split(".") as [string, string, string];
    expect((await reset(token, "short")).status).toBe(400);
    expect((await reset(`${id}.${Number(expires) + 60_000}.${sig}`)).status).toBe(400);
    const [other] = await db.select().from(t.adminUsers).where(eq(t.adminUsers.email, "admin@trine.test"));
    expect((await reset(`${other!.id}.${expires}.${sig}`)).status).toBe(400);
    vi.useFakeTimers({ toFake: ["Date"], now: Number(expires) + 1 });
    try { expect((await reset(token)).status).toBe(400); } finally { vi.useRealTimers(); }

    expect((await reset(token)).status).toBe(200);
    expect((await reset(token, "another-new-password")).status).toBe(400);
    expect((await admin("GET", "/me", undefined, { cookie: session })).status).toBe(401);
    expect((await admin("POST", "/login", { email: u!.email, password: "a-long-password" }, anon)).status).toBe(401);
    expect((await admin("POST", "/login", { email: u!.email, password: "a-brand-new-password" }, anon)).status).toBe(200);
  });
  it("signs out for good", async () => {
    const c = await login("staff@trine.test");
    await admin("POST", "/logout", {}, { cookie: c });
    expect((await admin("GET", "/me", undefined, { cookie: c })).status).toBe(401);
  });
});

describe("creating shipments", () => {
  it("restarts the numbering each month", async () => {
    expect(await nextTrackingNumber(203001)).toBe("TRN-203001-00001");
    expect(await nextTrackingNumber(203001)).toBe("TRN-203001-00002");
    expect(await nextTrackingNumber(203002)).toBe("TRN-203002-00001");
  });
  it("gives simultaneous shipments unique, well-formed numbers", async () => {
    const made = await Promise.all(Array.from({ length: 12 }, () => create({ airlineAwb: "" })));
    const numbers = made.map((s) => s.trackingNumber);
    expect(new Set(numbers).size).toBe(12);
    for (const n of numbers) expect(n).toMatch(new RegExp(`^TRN-${currentPeriod()}-\\d{5}$`));
  });
  it("validates input and the airline's AWB format, and reuses the customer record", async () => {
    expect((await admin("POST", "/shipments", input({ airlineAwb: "157-12345675" }))).body.error).toMatch(/start with 235/);
    expect((await admin("POST", "/shipments", input({ customerEmail: "nope" }))).status).toBe(400);
    expect((await admin("POST", "/shipments", input({ estimatedArrival: "2020-01-01" }))).body.error).toMatch(/before the booking date/);
    const [a, b] = [await create(), await create({ customerEmail: "ADA@example.com" })];
    expect(a.airlineAwb).toBe("235-12345675");
    expect(a.customerId).toBe(b.customerId);
  });
  it("separates consolidated shipments by House AWB", async () => {
    await create({ airlineAwb: "235-11111110", houseAwb: "H1" });
    await create({ airlineAwb: "235-11111110", houseAwb: "H2" });
    expect((await admin("POST", "/shipments", input({ airlineAwb: "235-11111110", houseAwb: "H1" }))).status).toBe(409);
  });
});

describe("public tracking", () => {
  it("finds a shipment and exposes nothing internal", async () => {
    const s = await create({ airlineAwb: "235-22222220" });
    await admin("POST", `/shipments/${s.id}/events`, { status: "exception", date: s.bookingDate, time: "10:00", remarks: "SECRET-EVENT", customerVisible: false });
    const r = await search(s.trackingNumber.toLowerCase());
    expect(r.status).toBe(200);
    expect(r.body.shipment).toMatchObject({ trackingNumber: s.trackingNumber, airline: "Turkish Airlines Cargo", awb: "235-22222220", status: { code: "booking_confirmed" }, airlineDataPending: true, isTestData: false });
    const raw = JSON.stringify(r.body);
    for (const secret of ["SECRET", "Ada", "example.com", "803 000", "Machine parts", s.id, "admin@trine"]) expect(raw).not.toContain(secret);
  });
  it("accepts DHL Express waybills and links customers to DHL", async () => {
    const { airline } = (await admin("POST", "/airlines", { airlineName: "DHL Express", airlineCode: "AJK", trackingProvider: "default", awbPrefixes: [], awbFormat: "###-########", isActive: true })).body;
    expect((await admin("POST", "/shipments", input({ airlineId: airline.id, airlineAwb: "235-12345675" }))).body.error).toMatch(/10 digits/);
    const s = await create({ airlineId: airline.id, airlineAwb: "12 3456 7890" });
    expect(s.airlineAwb).toBe("1234567890");
    expect((await search(s.trackingNumber)).body.shipment).toMatchObject({
      airline: "DHL Express", awb: "1234567890", airlineDataPending: false,
      courier: { name: "DHL", url: "https://www.dhl.com/ca-en/home/tracking.html?tracking-id=1234567890&submit=1" },
    });
    expect(calls).toEqual([]);
    const other = await create({ airlineAwb: "235-99999990" });
    expect((await search(other.trackingNumber)).body.shipment.courier).toBeNull();
  });
  it("explains invalid, unknown and enquiry numbers", async () => {
    expect((await search("hello")).body.code).toBe("invalid");
    expect((await search("TRN-2020-99999")).status).toBe(404);
    expect((await search("TRN-NG-26-000001")).body.code).toBe("enquiry_reference");
    expect((await search("' OR 1=1 --")).status).toBe(400);
  });
  it("limits guessing", async () => {
    let last = 0;
    for (let i = 0; i < 22; i++) last = (await search(`TRN-2020-${String(i).padStart(5, "0")}`, "9.9.9.9")).status;
    expect(last).toBe(429);
  });
  it("searches by AWB only when enabled, and refuses shared AWBs", async () => {
    await create({ airlineAwb: "235-33333330" });
    expect((await search("235-33333330")).body.code).toBe("invalid");
    await admin("PUT", "/settings", { awbSearch: true });
    expect((await search("23533333330")).status).toBe(200);
    expect((await search("235-11111110")).body.code).toBe("ambiguous");
    await admin("PUT", "/settings", { awbSearch: false });
  });
});

describe("manual updates", () => {
  it("adds, hides and deletes milestones, and derives the status from them", async () => {
    const s = await create({ airlineAwb: "" });
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const add = (status: string, date: string, over = {}) => admin("POST", `/shipments/${s.id}/events`, { status, date, time: "09:00", location: "Lagos (LOS)", ...over });
    const departed = await admin("GET", `/shipments/${s.id}`).then(() => add("departed_origin", yesterday, { remarks: "On TK626" }));
    // Adding an older event afterwards must not move the status backwards.
    expect((await add("shipment_received", s.bookingDate)).body.currentStatus).toBe("departed_origin");
    expect((await add("delivered", "2099-01-01")).status).toBe(400);
    const pub = (await search(s.trackingNumber)).body.shipment;
    expect(pub.events[0]).toMatchObject({ description: "Departed Origin", location: "Lagos (LOS)", time: "09:00", utcOffset: "+01:00", remarks: "On TK626", source: "trine" });
    const state = Object.fromEntries(pub.milestones.map((m: any) => [m.status, m.state]));
    expect(state).toMatchObject({ booking_confirmed: "completed", shipment_received: "completed", departed_origin: "current", in_transit: "upcoming", delivered: "upcoming" });
    expect(state.processing).toBeUndefined(); // skipped, so not claimed as confirmed
    const id = departed.body.event.id;
    expect((await admin("PATCH", `/shipments/${s.id}/events/${id}`, { customerVisible: false })).body.currentStatus).toBe("shipment_received");
    expect((await admin("DELETE", `/shipments/${s.id}/events/${id}`)).status).toBe(200);
    const detail = (await admin("GET", `/shipments/${s.id}`)).body;
    expect(detail.history.map((h: any) => h.action)).toEqual(expect.arrayContaining(["shipment.created", "event.added", "event.hidden", "event.deleted"]));
  });
  it("emails each status once", async () => {
    const s = await create({ airlineAwb: "" });
    const now = new Date(Date.now() + 3_600_000 - 60_000).toISOString();
    const add = (status: string) => admin("POST", `/shipments/${s.id}/events`, { status, date: now.slice(0, 10), time: now.slice(11, 16) });
    await add("customs_clearance"); await add("exception"); await add("customs_clearance"); await add("delivered");
    const subjects = emails.map((e) => e.subject);
    expect(subjects.filter((x) => x.startsWith("Shipment in customs"))).toHaveLength(1);
    expect(subjects.filter((x) => x.startsWith("Shipment delivered"))).toHaveLength(1);
    expect(emails[0]!.to).toEqual(["ada@example.com"]);
  });
});

describe("airline synchronisation", () => {
  const events: [string, string, string][] = [["RCS", "LOS", iso(3, "10:00")], ["DEP", "LOS", iso(2, "22:00")], ["RCF", "IST", iso(1, "06:00")]];
  it("registers once, stores events without duplicates, and shows the airline estimate as an estimate", async () => {
    const s = await create({ airlineAwb: "235-44444440" });
    provider = (path, awb) => ok([{ number: awb, ...(path === "gettrackinfo" ? { track_info: airlineData(events) } : {}) }]);
    // A customer looking up a stale shipment triggers the refresh.
    const pub = (await search(s.trackingNumber)).body.shipment;
    expect(pub.status.code).toBe("arrived_transit_hub");
    expect(pub.events[0]).toMatchObject({ location: "Istanbul (IST)", source: "airline" });
    expect(pub.estimatedArrival).toBe("2099-01-01");
    expect(pub.flights[0]).toMatchObject({ arrivalConfirmed: false });
    expect(pub.airlineDataPending).toBe(false);
    // Viewing again inside the interval costs nothing.
    calls.length = 0;
    await search(s.trackingNumber);
    expect(calls).toEqual([]);
    const db = await getDb();
    await db.update(t.shipments).set({ lastSyncedAt: null }).where(eq(t.shipments.id, s.id));
    provider = (_p, awb) => ok([{ number: awb, track_info: airlineData([...events.slice(0, 2), ["RCF", "IST", iso(1, "06:20")], ["DLV", "LHR", iso(0, "00:00")]]) }]);
    const sync = (await admin("POST", `/shipments/${s.id}/sync`, {})).body;
    expect(sync).toMatchObject({ status: "success", added: 1 });
    expect(calls).toEqual(["gettrackinfo:235-44444440"]);
    const rows = await db.select().from(t.trackingEvents).where(eq(t.trackingEvents.shipmentId, s.id));
    expect(rows.filter((r) => r.source === "17track")).toHaveLength(4);
    expect((await search(s.trackingNumber)).body.shipment.status.code).toBe("delivered");
    expect((await admin("DELETE", `/shipments/${s.id}/events/${rows.find((r) => r.source === "17track")!.id}`)).status).toBe(400);
  });
  it("keeps history, logs the failure and backs off when the airline is unavailable", async () => {
    const s = await create({ airlineAwb: "235-55555550" });
    provider = () => new Response("down", { status: 503 });
    const r = (await admin("POST", `/shipments/${s.id}/sync`, {})).body;
    expect(r).toMatchObject({ status: "failed", message: "17TRACK returned HTTP 503" });
    const d = (await admin("GET", `/shipments/${s.id}`)).body;
    expect(d.shipment).toMatchObject({ syncFailures: 1, lastSyncedAt: null, currentStatus: "booking_confirmed" });
    expect(d.syncLogs[0]).toMatchObject({ syncStatus: "failed", errorMessage: "17TRACK returned HTTP 503" });
    expect(d.events).toHaveLength(1);
    expect((await search(s.trackingNumber)).status).toBe(200);
  });
  it("accepts signed webhooks for every shipment on the AWB and rejects unsigned ones", async () => {
    const [a, b] = [await create({ airlineAwb: "235-66666660", houseAwb: "A" }), await create({ airlineAwb: "235-66666660", houseAwb: "B" })];
    const body = JSON.stringify({ event: "AWB_UPDATED", data: { number: "235-66666660", track_info: airlineData(events) } });
    const send = (sign: string) => hook17(new Request(`${ORIGIN}/api/webhooks/17track`, { method: "POST", headers: { sign }, body }));
    expect((await send("bad")).status).toBe(401);
    const sign = createHash("sha256").update(`${body}/key17`).digest("hex");
    expect(await (await send(sign)).json()).toMatchObject({ shipments: 2, added: 6 });
    expect(await (await send(sign)).json()).toMatchObject({ shipments: 2, added: 0 });
    for (const s of [a, b]) expect((await admin("GET", `/shipments/${s.id}`)).body.shipment.currentStatus).toBe("arrived_transit_hub");
  });
  it("tracks a connecting airline's AWB on a segment", async () => {
    const s = await create({ airlineAwb: "235-77777770" });
    const qatar = (await admin("GET", "/airlines")).body.airlines.find((x: any) => x.airlineCode === "QR").id;
    expect((await admin("POST", `/shipments/${s.id}/segments`, { airlineId: qatar, airlineAwb: "157-11111110", origin: "IST", destination: "LHR", flightNumber: "QR 7", departureDate: "", arrivalDate: "" })).status).toBe(200);
    provider = (path, awb) => ok([{ number: awb, ...(path === "gettrackinfo" ? { track_info: airlineData(awb.startsWith("157") ? [["DEP", "IST", iso(0, "00:00")]] : events) } : {}) }]);
    await admin("POST", `/shipments/${s.id}/sync`, {});
    expect(calls).toContain("gettrackinfo:157-11111110");
    expect((await admin("GET", `/shipments/${s.id}`)).body.shipment.currentStatus).toBe("in_transit");
    // Webhooks for the connecting AWB reach the shipment too.
    const body = JSON.stringify({ event: "AWB_UPDATED", data: { number: "157-11111110", track_info: airlineData([["RCF", "LHR", iso(0, "00:00")]]) } });
    const res = await hook17(new Request(`${ORIGIN}/api/webhooks/17track`, { method: "POST", headers: { sign: createHash("sha256").update(`${body}/key17`).digest("hex") }, body }));
    expect(await res.json()).toMatchObject({ shipments: 1, added: 1 });
  });
  it("runs from cron with the secret only, and never uses mock data in production", async () => {
    expect((await cron(new Request(`${ORIGIN}/api/cron/sync-tracking`))).status).toBe(401);
    const s = await create({ airlineAwb: "235-88888880" });
    const res = await cron(new Request(`${ORIGIN}/api/cron/sync-tracking`, { headers: { authorization: "Bearer cron" } }));
    expect((await res.json() as any).processed).toBeGreaterThan(0);
    expect(calls).toContain("gettrackinfo:235-88888880");
    delete process.env.TRACK17_API_KEY;
    const db = await getDb();
    await db.update(t.shipments).set({ lastSyncedAt: null }).where(eq(t.shipments.id, s.id));
    expect((await admin("POST", `/shipments/${s.id}/sync`, {})).body.message).toMatch(/not configured/);
    process.env.TRACK17_API_KEY = "key17";
    const all = await db.select().from(t.trackingEvents).where(eq(t.trackingEvents.source, "mock"));
    expect(all).toHaveLength(0);
  });
});

describe("managing", () => {
  it("filters the list", async () => {
    const s = await create({ customerName: "Zed 100%_Ltd", airlineAwb: "", origin: "Kano" });
    const list = async (q: string) => (await admin("GET", `/shipments?${q}`)).body;
    expect((await list("customer=100%25_&origin=kano&status=booking_confirmed")).shipments.map((x: any) => x.id)).toEqual([s.id]);
    expect((await list(`airlineId=${turkish}&bookedFrom=2020-01-01&bookedTo=2020-01-02`)).total).toBe(0);
    expect((await list("status=nonsense")).error).toMatch(/status/);
  });
  it("audits edits and hides, but keeps, deleted shipments", async () => {
    const s = await create({ airlineAwb: "" });
    await admin("PUT", `/shipments/${s.id}`, input({ airlineAwb: "", customerName: "New Name" }));
    const h = (await admin("GET", `/shipments/${s.id}`)).body.history.find((x: any) => x.action === "shipment.updated");
    expect(h.details).toEqual({ customerName: ["Ada Obi", "New Name"] });
    expect((await admin("DELETE", `/shipments/${s.id}`, { confirm: "TRN-0000-00000", reason: "duplicate" })).status).toBe(400);
    expect((await admin("DELETE", `/shipments/${s.id}`, { confirm: s.trackingNumber, reason: "duplicate" })).status).toBe(200);
    expect((await search(s.trackingNumber)).status).toBe(404);
    const db = await getDb();
    expect((await db.select().from(t.shipments).where(eq(t.shipments.id, s.id)))[0]!.deletedAt).not.toBeNull();
  });
  it("manages airlines and users", async () => {
    const airline = { airlineName: "Test Air", airlineCode: "zz", trackingProvider: "manual", awbPrefixes: ["999"], awbFormat: "###-########", isActive: true };
    const made = await admin("POST", "/airlines", airline);
    expect(made.body.airline.airlineCode).toBe("ZZ");
    expect((await admin("POST", "/airlines", airline)).status).toBe(409);
    expect((await admin("PUT", `/airlines/${made.body.airline.id}`, { ...airline, isActive: false })).body.airline.isActive).toBe(false);
    expect((await admin("POST", "/users", { name: "Bo B", email: "bo@trine.test", role: "staff", password: "short" })).status).toBe(400);
    const me = (await admin("GET", "/me")).body.user;
    expect((await admin("PUT", `/users/${me.id}`, { name: "x y", role: "viewer", isActive: true })).status).toBe(400);
    expect(JSON.stringify((await admin("GET", "/users")).body)).not.toContain("scrypt");
  });
});
