import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { audit } from "../../audit.js";
import { config } from "../../config.js";
import { getDb } from "../../db/client.js";
import { shipments, trackingSyncLogs } from "../../db/schema.js";
import { awbSearchEnabled, setAwbSearch } from "../../settings.js";
import { cargoAi } from "../../tracking/providers/cargoai.js";
import { seventeenTrack } from "../../tracking/providers/seventeen-track.js";
import { body, type Route } from "../route.js";

export const settingsRoutes: Route[] = [
  {
    method: "GET", path: "/settings", role: "viewer",
    handle: async () => {
      const db = await getDb();
      const failures = await db.select({
        trackingNumber: shipments.trackingNumber, shipmentId: shipments.id, provider: trackingSyncLogs.provider, error: trackingSyncLogs.errorMessage, at: trackingSyncLogs.syncedAt,
      }).from(trackingSyncLogs).innerJoin(shipments, eq(shipments.id, trackingSyncLogs.shipmentId))
        .where(sql`${trackingSyncLogs.syncStatus} = 'failed' and ${trackingSyncLogs.syncedAt} > now() - interval '7 days' and ${shipments.deletedAt} is null`)
        .orderBy(desc(trackingSyncLogs.syncedAt)).limit(20);
      return {
        awbSearch: await awbSearchEnabled(),
        defaultProvider: config.trackingProvider,
        mockMode: config.trackingMock,
        emailConfigured: Boolean(config.resendApiKey),
        providers: [seventeenTrack, cargoAi].map((p) => ({ id: p.id, label: p.label, configured: p.configured(), setupHint: p.setupHint })),
        failures,
      };
    },
  },
  {
    method: "PUT", path: "/settings", role: "admin",
    handle: async ({ req, user }) => {
      const { awbSearch } = await body(req, z.object({ awbSearch: z.boolean() }));
      await setAwbSearch(awbSearch);
      await audit(user.email, "settings.updated", "settings", "public_awb_search", { awbSearch });
      return { ok: true };
    },
  },
];
