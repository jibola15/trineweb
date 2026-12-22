CREATE TYPE "public"."conversation_status" AS ENUM('ai_handling', 'awaiting_human', 'assigned', 'human_handling', 'resolved', 'closed');--> statement-breakpoint
CREATE TYPE "public"."email_status" AS ENUM('pending', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."enquiry_category" AS ENUM('dangerous_goods', 'freight', 'quotation', 'customs', 'general', 'human_request');--> statement-breakpoint
CREATE TYPE "public"."enquiry_status" AS ENUM('new', 'escalated', 'in_review', 'quoted', 'resolved', 'closed');--> statement-breakpoint
CREATE TYPE "public"."escalation_status" AS ENUM('open', 'assigned', 'resolved');--> statement-breakpoint
CREATE TYPE "public"."message_role" AS ENUM('user', 'assistant', 'tool', 'system_note');--> statement-breakpoint
CREATE TYPE "public"."regulatory_status" AS ENUM('current', 'superseded', 'pending_verification');--> statement-breakpoint
CREATE TYPE "public"."region" AS ENUM('ng', 'uk');--> statement-breakpoint
CREATE TYPE "public"."team" AS ENUM('sales', 'dg', 'freight', 'technical', 'general');--> statement-breakpoint
CREATE SEQUENCE "public"."enquiry_ref_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "ai_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"total_tokens" integer,
	"latency_ms" integer,
	"ok" boolean NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"entity" text,
	"entity_id" text,
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversation_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"role" "message_role" NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"tool_name" text,
	"tool_payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"region" "region" NOT NULL,
	"status" "conversation_status" DEFAULT 'ai_handling' NOT NULL,
	"customer_id" uuid,
	"draft" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"user_message_count" integer DEFAULT 0 NOT NULL,
	"ip_hash" text,
	"user_agent" text,
	"page_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text,
	"company" text,
	"email" text,
	"phone" text,
	"country" text,
	"contact_preference" text,
	"consent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dangerous_goods_details" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"product_name" text,
	"description" text,
	"intended_use" text,
	"un_number" text,
	"proper_shipping_name" text,
	"hazard_class" text,
	"subsidiary_risk" text,
	"packing_group" text,
	"lithium_battery" jsonb,
	"infectious_substance" boolean,
	"verification_status" text DEFAULT 'unverified' NOT NULL,
	"verified_by" text,
	"verified_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "email_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enquiry_id" uuid,
	"to_addresses" text[] NOT NULL,
	"subject" text NOT NULL,
	"body_html" text NOT NULL,
	"body_text" text NOT NULL,
	"status" "email_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"provider_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "enquiries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"region" "region" NOT NULL,
	"conversation_id" uuid,
	"customer_id" uuid,
	"category" "enquiry_category" NOT NULL,
	"status" "enquiry_status" DEFAULT 'new' NOT NULL,
	"is_dangerous_goods" boolean DEFAULT false NOT NULL,
	"quote_requested" boolean DEFAULT false NOT NULL,
	"requested_services" text[] DEFAULT '{}'::text[] NOT NULL,
	"cargo_description" text,
	"required_ship_date" text,
	"comments" text,
	"summary" text,
	"escalation_reason" text,
	"recommended_next_action" text,
	"ai_preliminary_assessment" text,
	"source" text DEFAULT 'chat' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "enquiry_cargo_details" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"physical_state" text,
	"quantity" text,
	"number_of_packages" integer,
	"net_weight_kg" numeric,
	"gross_weight_kg" numeric,
	"dimensions" jsonb,
	"package_type" text,
	"existing_packaging" text,
	"temperature_requirements" text,
	"sds_available" boolean,
	"calculation" jsonb
);
--> statement-breakpoint
CREATE TABLE "escalations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enquiry_id" uuid,
	"conversation_id" uuid,
	"team" "team" NOT NULL,
	"reason" text NOT NULL,
	"status" "escalation_status" DEFAULT 'open' NOT NULL,
	"assigned_to" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limits_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE TABLE "regulatory_references" (
	"id" text PRIMARY KEY NOT NULL,
	"regulation" text NOT NULL,
	"source_name" text NOT NULL,
	"edition" text NOT NULL,
	"publication_date" text,
	"effective_date" text NOT NULL,
	"expiry_date" text,
	"official_url" text NOT NULL,
	"licensing_status" text NOT NULL,
	"permitted_usage" text NOT NULL,
	"status" "regulatory_status" NOT NULL,
	"last_verified_at" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipment_routes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enquiry_id" uuid NOT NULL,
	"origin_country" text,
	"origin_city" text,
	"destination_country" text,
	"destination_city" text,
	"transport_mode" text,
	"collection_required" boolean,
	"customs_clearance_required" boolean,
	"final_delivery_required" boolean
);
--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_messages" ADD CONSTRAINT "conversation_messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dangerous_goods_details" ADD CONSTRAINT "dangerous_goods_details_enquiry_id_enquiries_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."enquiries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_notifications" ADD CONSTRAINT "email_notifications_enquiry_id_enquiries_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."enquiries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enquiry_cargo_details" ADD CONSTRAINT "enquiry_cargo_details_enquiry_id_enquiries_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."enquiries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalations" ADD CONSTRAINT "escalations_enquiry_id_enquiries_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."enquiries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalations" ADD CONSTRAINT "escalations_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_routes" ADD CONSTRAINT "shipment_routes_enquiry_id_enquiries_id_fk" FOREIGN KEY ("enquiry_id") REFERENCES "public"."enquiries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_created_idx" ON "ai_usage" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_entity_idx" ON "audit_logs" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "messages_conversation_idx" ON "conversation_messages" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE INDEX "conversations_status_idx" ON "conversations" USING btree ("status");--> statement-breakpoint
CREATE INDEX "conversations_created_idx" ON "conversations" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "customers_email_uq" ON "customers" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "customers_phone_idx" ON "customers" USING btree ("phone");--> statement-breakpoint
CREATE UNIQUE INDEX "dg_enquiry_uq" ON "dangerous_goods_details" USING btree ("enquiry_id");--> statement-breakpoint
CREATE INDEX "dg_un_idx" ON "dangerous_goods_details" USING btree ("un_number");--> statement-breakpoint
CREATE INDEX "email_status_idx" ON "email_notifications" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "enquiries_reference_uq" ON "enquiries" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "enquiries_category_idx" ON "enquiries" USING btree ("category","created_at");--> statement-breakpoint
CREATE INDEX "enquiries_status_idx" ON "enquiries" USING btree ("status");--> statement-breakpoint
CREATE INDEX "enquiries_customer_idx" ON "enquiries" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cargo_enquiry_uq" ON "enquiry_cargo_details" USING btree ("enquiry_id");--> statement-breakpoint
CREATE INDEX "escalations_status_idx" ON "escalations" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "route_enquiry_uq" ON "shipment_routes" USING btree ("enquiry_id");--> statement-breakpoint
CREATE INDEX "route_countries_idx" ON "shipment_routes" USING btree ("origin_country","destination_country");