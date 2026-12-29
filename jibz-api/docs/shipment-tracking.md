# Shipment tracking

Staff register shipments in the dashboard; customers look them up at `/track-shipment` with a Trine tracking number.

| Part | Where |
|---|---|
| Customer page | `track-shipment.html`, `tracking/` (website host) |
| Dashboard | `public/admin/` → `https://<api-host>/admin` |
| Public API | `api/track.ts` |
| Dashboard API | `api/admin.ts` → `src/admin/` (sign-in, roles, routes) |
| Shipments | `src/shipments/` (validation, numbering, database operations, public view) |
| Airline integration | `src/tracking/` (`providers/`, `status-map.ts`, `ingest.ts`, `sync.ts`) |
| Customer emails | `src/notifications/` |
| Migration | `drizzle/0001_shipment_tracking.sql` (adds tables and two nullable columns; removes nothing) |

## Going live

Do these in order. The migration must run before the new API is deployed.

1. **Migrate the database:** in `jibz-api`, run `npm run db:migrate`. This also adds the eight initial airlines.
2. **Create the first administrator:** `npm run admin:create -- you@example.com "Your Name"`. The password is printed once. Add other staff under **Users** in the dashboard. Running the command again for the same email resets the password.
3. **Set environment variables** in Vercel (see `.env.example`, “Shipment tracking”). None is mandatory: without them, tracking works with manual updates.
4. **Deploy:** push to `main`. Vercel publishes the website, API and dashboard together. Then open `https://trineweb.vercel.app/admin` and sign in.
5. Create a real shipment, look it up on the website, and check the customer email arrives.

## Activating live airline data

Provider keys only go in Vercel's environment variables. The dashboard's **Tracking settings** page shows what is connected.

**17TRACK** (polling and webhooks)
1. Get a key at https://api.17track.net and ask 17TRACK to enable the **Air Cargo API**; accounts without it get error -18019600.
2. Set `TRACK17_API_KEY` and `TRACKING_PROVIDER=17track`, then redeploy.
3. In the 17TRACK dashboard, set the webhook to `https://<api-host>/api/webhooks/17track`.

**CargoAi** (webhooks only; it has no look-up endpoint)
1. Get an API key from CargoAi. Each subscription costs credits and lasts 21 days; it is renewed only while the shipment is moving.
2. Set `CARGOAI_API_KEY`, and `TRACKING_PROVIDER=cargoai` or choose CargoAi for individual airlines. Redeploy.
3. In the CargoCONNECT portal, under Settings > Callbacks, choose **API Key HMAC**. Other callback types are rejected.

**Direct airline APIs** need a contract with the airline. None is included. Add a client in `src/tracking/providers/direct.ts`.

**DHL Express** uses ten-digit waybills, which the air cargo providers cannot look up. Staff add milestones, and the tracking page links to DHL's own live tracking (`src/shipments/courier.ts`). This applies to the airline named “DHL Express”.

Neither integration has been run against a live account yet. Test one real AWB with each before relying on it.

## How updates work

- Airline data is refreshed by webhook, when a customer opens a shipment not checked for `SYNC_INTERVAL_MINUTES`, by the daily job (05:00 UTC), or by **Sync airline tracking** in the dashboard.
- Vercel's Hobby plan only allows daily cron jobs. For more frequent runs, use a Pro plan with a shorter schedule in `vercel.json`, or have any scheduler call `GET /api/cron/sync-tracking` with `Authorization: Bearer $CRON_SECRET`.
- Failures are logged, retried with increasing delays, and never remove existing events. Delivered, cancelled and 120-day-old shipments are no longer polled.
- The current status is always the newest customer-visible event, whether from an airline or staff. To change it, add a milestone.
- Dates an airline only plans or estimates are stored on flight legs and labelled as estimates, never as events.
- Customers are emailed once per status: received, dispatched, in transit, arrived, customs, ready for collection, delivered, delayed.

## Roles

| | View only | Staff | Administrator |
|---|---|---|---|
| View shipments | ✓ | ✓ | ✓ |
| Create, edit, add milestones, sync | | ✓ | ✓ |
| Delete shipments, manage airlines, users and settings | | | ✓ |

Deleting hides a shipment but keeps its record. Changes are recorded in `audit_logs` and shown on the shipment page.

## Test data

Shipments created anywhere except production are flagged as test data: they show a “Test data” banner, send no emails, and are invisible in production. For local work with simulated airline data:

```bash
DATABASE_URL= AI_PROVIDER=mock TRACKING_MOCK=true TRACKING_PROVIDER=17track npm run dev
```
Check that the start-up line says `PGlite in-memory`, then use the sign-in it prints at http://localhost:3000/admin. AWBs ending in 0 simulate an airline with no data yet.

## Endpoints

| Endpoint | Access |
|---|---|
| `POST /api/track` `{ "number": "TRN-202612-00001" }` | Public, rate limited, `ALLOWED_ORIGINS` only |
| `/api/admin/login`, `/logout`, `/me` | Session cookie |
| `/api/admin/forgot-password`, `/reset-password` | None; the emailed link works once, for 30 minutes, and is signed with `CRON_SECRET` |
| `/api/admin/shipments` and `/:id`, `/:id/events`, `/:id/segments`, `/:id/sync` | By role |
| `/api/admin/airlines`, `/users`, `/settings` | By role |
| `POST /api/webhooks/17track`, `/cargoai` | Provider signature |
| `GET /api/cron/sync-tracking` | `CRON_SECRET` |
