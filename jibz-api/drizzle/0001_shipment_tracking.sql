CREATE TYPE "public"."admin_role" AS ENUM('admin', 'staff', 'viewer');--> statement-breakpoint
CREATE TYPE "public"."shipment_status" AS ENUM('booking_confirmed', 'shipment_received', 'processing', 'ready_for_dispatch', 'departed_origin', 'in_transit', 'arrived_transit_hub', 'arrived_destination', 'customs_clearance', 'ready_for_collection', 'delivered', 'delayed', 'exception', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."shipment_type" AS ENUM('air_freight', 'ocean_freight', 'road_freight', 'dangerous_goods', 'other');--> statement-breakpoint
CREATE TYPE "public"."sync_status" AS ENUM('success', 'no_data', 'subscribed', 'skipped', 'failed');--> statement-breakpoint
CREATE TYPE "public"."tracking_provider" AS ENUM('default', '17track', 'cargoai', 'direct', 'manual');--> statement-breakpoint
CREATE TYPE "public"."tracking_source" AS ENUM('manual', '17track', 'cargoai', 'direct', 'mock');--> statement-breakpoint
CREATE TABLE "admin_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "admin_role" DEFAULT 'staff' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "airlines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"airline_name" text NOT NULL,
	"airline_code" text NOT NULL,
	"tracking_provider" "tracking_provider" DEFAULT 'default' NOT NULL,
	"awb_prefixes" text[] DEFAULT '{}'::text[] NOT NULL,
	"awb_format" text DEFAULT '###-########' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "airlines_code_ck" CHECK ("airlines"."airline_code" ~ '^[A-Z0-9]{2,3}$')
);
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipment_segments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shipment_id" uuid NOT NULL,
	"airline_id" uuid,
	"airline_awb" text,
	"origin" text NOT NULL,
	"destination" text NOT NULL,
	"flight_number" text,
	"departure_date" timestamp with time zone,
	"departure_actual" boolean DEFAULT false NOT NULL,
	"arrival_date" timestamp with time zone,
	"arrival_actual" boolean DEFAULT false NOT NULL,
	"segment_status" text DEFAULT 'planned' NOT NULL,
	"source" "tracking_source" DEFAULT 'manual' NOT NULL,
	"external_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "segments_status_ck" CHECK ("shipment_segments"."segment_status" in ('planned', 'departed', 'arrived', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "shipments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tracking_number" text NOT NULL,
	"customer_id" uuid,
	"customer_name" text NOT NULL,
	"customer_company" text,
	"customer_email" text,
	"customer_phone" text,
	"customer_reference" text,
	"airline_id" uuid,
	"airline_awb" text,
	"house_awb" text,
	"shipment_type" "shipment_type" DEFAULT 'air_freight' NOT NULL,
	"origin_country" text NOT NULL,
	"origin" text NOT NULL,
	"destination_country" text NOT NULL,
	"destination" text NOT NULL,
	"origin_airport" text,
	"destination_airport" text,
	"booking_date" date NOT NULL,
	"estimated_arrival" date,
	"airline_eta" timestamp with time zone,
	"current_status" "shipment_status" DEFAULT 'booking_confirmed' NOT NULL,
	"description" text,
	"internal_notes" text,
	"notify_customer" boolean DEFAULT true NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"last_event_at" timestamp with time zone,
	"last_synced_at" timestamp with time zone,
	"next_sync_at" timestamp with time zone,
	"sync_failures" integer DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shipments_tracking_number_ck" CHECK ("shipments"."tracking_number" ~ '^TRN-[0-9]{4}-[0-9]{5,}$')
);
--> statement-breakpoint
CREATE TABLE "tracking_counters" (
	"year" integer PRIMARY KEY NOT NULL,
	"last_number" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tracking_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shipment_id" uuid NOT NULL,
	"status" "shipment_status",
	"location" text,
	"event_description" text NOT NULL,
	"remarks" text,
	"event_date" date NOT NULL,
	"event_time" time,
	"utc_offset" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"source" "tracking_source" NOT NULL,
	"customer_visible" boolean DEFAULT true NOT NULL,
	"external_event_id" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tracking_registrations" (
	"provider" "tracking_source" NOT NULL,
	"awb" text NOT NULL,
	"registered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	CONSTRAINT "tracking_registrations_provider_awb_pk" PRIMARY KEY("provider","awb")
);
--> statement-breakpoint
CREATE TABLE "tracking_sync_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shipment_id" uuid,
	"provider" text NOT NULL,
	"trigger" text NOT NULL,
	"sync_status" "sync_status" NOT NULL,
	"events_added" integer DEFAULT 0 NOT NULL,
	"error_message" text,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "email_notifications" ADD COLUMN "shipment_id" uuid;--> statement-breakpoint
ALTER TABLE "email_notifications" ADD COLUMN "notification_key" text;--> statement-breakpoint
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_user_id_admin_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."admin_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_segments" ADD CONSTRAINT "shipment_segments_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_segments" ADD CONSTRAINT "shipment_segments_airline_id_airlines_id_fk" FOREIGN KEY ("airline_id") REFERENCES "public"."airlines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_airline_id_airlines_id_fk" FOREIGN KEY ("airline_id") REFERENCES "public"."airlines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_created_by_admin_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracking_events" ADD CONSTRAINT "tracking_events_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracking_events" ADD CONSTRAINT "tracking_events_created_by_admin_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracking_sync_logs" ADD CONSTRAINT "tracking_sync_logs_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_sessions_user_idx" ON "admin_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "admin_sessions_expires_idx" ON "admin_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "admin_users_email_uq" ON "admin_users" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "airlines_code_uq" ON "airlines" USING btree ("airline_code");--> statement-breakpoint
CREATE INDEX "segments_shipment_idx" ON "shipment_segments" USING btree ("shipment_id","departure_date");--> statement-breakpoint
CREATE INDEX "segments_awb_idx" ON "shipment_segments" USING btree ("airline_awb");--> statement-breakpoint
CREATE UNIQUE INDEX "segments_external_uq" ON "shipment_segments" USING btree ("shipment_id","external_key");--> statement-breakpoint
CREATE UNIQUE INDEX "shipments_tracking_number_uq" ON "shipments" USING btree ("tracking_number");--> statement-breakpoint
CREATE UNIQUE INDEX "shipments_house_awb_uq" ON "shipments" USING btree ("airline_awb","house_awb") WHERE "shipments"."house_awb" is not null and "shipments"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "shipments_awb_idx" ON "shipments" USING btree ("airline_awb");--> statement-breakpoint
CREATE INDEX "shipments_status_idx" ON "shipments" USING btree ("current_status");--> statement-breakpoint
CREATE INDEX "shipments_airline_idx" ON "shipments" USING btree ("airline_id");--> statement-breakpoint
CREATE INDEX "shipments_customer_idx" ON "shipments" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "shipments_booking_idx" ON "shipments" USING btree ("booking_date");--> statement-breakpoint
CREATE INDEX "shipments_next_sync_idx" ON "shipments" USING btree ("next_sync_at");--> statement-breakpoint
CREATE INDEX "tracking_events_shipment_idx" ON "tracking_events" USING btree ("shipment_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tracking_events_external_uq" ON "tracking_events" USING btree ("shipment_id","external_event_id");--> statement-breakpoint
CREATE INDEX "sync_logs_shipment_idx" ON "tracking_sync_logs" USING btree ("shipment_id","synced_at");--> statement-breakpoint
CREATE INDEX "sync_logs_status_idx" ON "tracking_sync_logs" USING btree ("sync_status","synced_at");--> statement-breakpoint
ALTER TABLE "email_notifications" ADD CONSTRAINT "email_notifications_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "email_shipment_notification_uq" ON "email_notifications" USING btree ("shipment_id","notification_key");--> statement-breakpoint
INSERT INTO "airlines" ("airline_name", "airline_code", "awb_prefixes") VALUES
	('Turkish Airlines Cargo', 'TK', '{235}'),
	('Qatar Airways Cargo', 'QR', '{157}'),
	('Ethiopian Airlines Cargo', 'ET', '{071}'),
	('Emirates SkyCargo', 'EK', '{176}'),
	('Lufthansa Cargo', 'LH', '{020}'),
	('Kenya Airways Cargo', 'KQ', '{706}'),
	('Air France KLM Cargo', 'AF', '{057,074}'),
	('British Airways World Cargo', 'BA', '{125}')
ON CONFLICT DO NOTHING;
