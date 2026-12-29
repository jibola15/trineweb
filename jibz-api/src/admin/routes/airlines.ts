import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { audit, changes } from "../../audit.js";
import { getDb } from "../../db/client.js";
import { airlines, shipments, trackingProvider } from "../../db/schema.js";
import { HttpError } from "../../http.js";
import { courierHint } from "../../shipments/courier.js";
import { integrationStatus } from "../../tracking/providers/index.js";
import { body, type Route } from "../route.js";

const Airline = z.object({
  airlineName: z.string().trim().min(2).max(100),
  airlineCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,3}$/, "Use the airline's 2- or 3-character code"),
  trackingProvider: z.enum(trackingProvider.enumValues),
  awbPrefixes: z.array(z.string().trim().regex(/^\d{3}$/, "Each prefix is three digits")).max(10),
  awbFormat: z.string().trim().min(3).max(30).regex(/^[#A-Z0-9 /-]+$/, "Use # for each digit, for example ###-########").regex(/#/, "Use # for each digit"),
  isActive: z.boolean(),
});

const codeTaken = async (code: string, exceptId?: string) => {
  const db = await getDb();
  const [row] = await db.select({ id: airlines.id }).from(airlines).where(eq(airlines.airlineCode, code));
  if (row && row.id !== exceptId) throw new HttpError(409, `An airline with code ${code} already exists`);
};

export const airlineRoutes: Route[] = [
  {
    method: "GET", path: "/airlines", role: "viewer",
    handle: async () => {
      const db = await getDb();
      const rows = await db.select().from(airlines).orderBy(asc(airlines.airlineName));
      return { airlines: rows.map((a) => {
        const waybillHint = courierHint(a.airlineName);
        return { ...a, waybillHint, integration: waybillHint && a.isActive ? { state: "manual", detail: "Updated by staff. Customers also get a link to DHL's tracking." } : integrationStatus(a) };
      }) };
    },
  },
  {
    method: "POST", path: "/airlines", role: "admin",
    handle: async ({ req, user }) => {
      const input = await body(req, Airline);
      await codeTaken(input.airlineCode);
      const db = await getDb();
      const [row] = await db.insert(airlines).values(input).returning();
      await audit(user.email, "airline.created", "airline", row!.id, input);
      return { airline: row };
    },
  },
  {
    method: "PUT", path: "/airlines/:id", role: "admin",
    handle: async ({ req, user, params }) => {
      const input = await body(req, Airline);
      const db = await getDb();
      const [before] = await db.select().from(airlines).where(eq(airlines.id, params[0]!));
      if (!before) throw new HttpError(404, "Airline not found");
      await codeTaken(input.airlineCode, before.id);
      const [row] = await db.update(airlines).set({ ...input, updatedAt: new Date() }).where(eq(airlines.id, before.id)).returning();
      // Let the new provider pick these shipments up on the next run.
      if (input.trackingProvider !== before.trackingProvider || input.isActive !== before.isActive) {
        await db.update(shipments).set({ nextSyncAt: null, syncFailures: 0 }).where(eq(shipments.airlineId, before.id));
      }
      await audit(user.email, "airline.updated", "airline", before.id, changes(before, input));
      return { airline: row };
    },
  },
];
