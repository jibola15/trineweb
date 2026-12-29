// Stage 1 schema plus shipment tracking (admin_users onwards). Stage 2–3 tables (uploaded_documents, quotations,
// quotation_items, knowledge_base, knowledge_sources, regulatory_reviews) are added in later migrations.
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn, boolean, check, date, index, integer, jsonb, numeric, pgEnum, pgSequence, pgTable, primaryKey, text, time, timestamp,
  uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const created = () => ts("created_at").notNull().defaultNow();
const updated = () => ts("updated_at").notNull().defaultNow();

export const regionEnum = pgEnum("region", ["ng", "uk"]);
export const conversationStatus = pgEnum("conversation_status", [
  "ai_handling", "awaiting_human", "assigned", "human_handling", "resolved", "closed",
]);
export const messageRole = pgEnum("message_role", ["user", "assistant", "tool", "system_note"]);
export const enquiryCategory = pgEnum("enquiry_category", [
  "dangerous_goods", "freight", "quotation", "customs", "general", "human_request",
]);
export const enquiryStatus = pgEnum("enquiry_status", ["new", "escalated", "in_review", "quoted", "resolved", "closed"]);
export const team = pgEnum("team", ["sales", "dg", "freight", "technical", "general"]);
export const escalationStatus = pgEnum("escalation_status", ["open", "assigned", "resolved"]);
export const emailStatus = pgEnum("email_status", ["pending", "sent", "failed"]);
export const regStatus = pgEnum("regulatory_status", ["current", "superseded", "pending_verification"]);

export const enquiryRefSeq = pgSequence("enquiry_ref_seq", { startWith: 1 });

export const customers = pgTable("customers", {
  id: uuid("id").primaryKey().defaultRandom(),
  fullName: text("full_name"),
  company: text("company"),
  email: text("email"),
  phone: text("phone"),
  country: text("country"),
  contactPreference: text("contact_preference"),
  consentAt: ts("consent_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  uniqueIndex("customers_email_uq").on(sql`lower(${t.email})`),
  index("customers_phone_idx").on(t.phone),
]);

export const conversations = pgTable("conversations", {
  id: uuid("id").primaryKey().defaultRandom(),
  region: regionEnum("region").notNull(),
  status: conversationStatus("status").notNull().default("ai_handling"),
  customerId: uuid("customer_id").references(() => customers.id),
  // Details captured progressively by Jibz (validated by EnquiryDraft in src/enquiry/draft.ts).
  draft: jsonb("draft").notNull().default({}),
  userMessageCount: integer("user_message_count").notNull().default(0),
  ipHash: text("ip_hash"),
  userAgent: text("user_agent"),
  pageUrl: text("page_url"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("conversations_status_idx").on(t.status), index("conversations_created_idx").on(t.createdAt)]);

export const conversationMessages = pgTable("conversation_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  role: messageRole("role").notNull(),
  content: text("content").notNull().default(""),
  toolName: text("tool_name"),
  toolPayload: jsonb("tool_payload"),
  createdAt: created(),
}, (t) => [index("messages_conversation_idx").on(t.conversationId, t.createdAt)]);

export const enquiries = pgTable("enquiries", {
  id: uuid("id").primaryKey().defaultRandom(),
  reference: text("reference").notNull(),
  region: regionEnum("region").notNull(),
  conversationId: uuid("conversation_id").references(() => conversations.id),
  customerId: uuid("customer_id").references(() => customers.id),
  category: enquiryCategory("category").notNull(),
  status: enquiryStatus("status").notNull().default("new"),
  isDangerousGoods: boolean("is_dangerous_goods").notNull().default(false),
  quoteRequested: boolean("quote_requested").notNull().default(false),
  requestedServices: text("requested_services").array().notNull().default(sql`'{}'::text[]`),
  cargoDescription: text("cargo_description"),
  requiredShipDate: text("required_ship_date"),
  comments: text("comments"),
  summary: text("summary"),
  escalationReason: text("escalation_reason"),
  recommendedNextAction: text("recommended_next_action"),
  // AI-generated, never a compliance decision.
  aiPreliminaryAssessment: text("ai_preliminary_assessment"),
  source: text("source").notNull().default("chat"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  uniqueIndex("enquiries_reference_uq").on(t.reference),
  index("enquiries_category_idx").on(t.category, t.createdAt),
  index("enquiries_status_idx").on(t.status),
  index("enquiries_customer_idx").on(t.customerId),
]);

export const enquiryCargoDetails = pgTable("enquiry_cargo_details", {
  id: uuid("id").primaryKey().defaultRandom(),
  enquiryId: uuid("enquiry_id").notNull().references(() => enquiries.id, { onDelete: "cascade" }),
  physicalState: text("physical_state"),
  quantity: text("quantity"),
  numberOfPackages: integer("number_of_packages"),
  netWeightKg: numeric("net_weight_kg"),
  grossWeightKg: numeric("gross_weight_kg"),
  dimensions: jsonb("dimensions"),
  packageType: text("package_type"),
  existingPackaging: text("existing_packaging"),
  temperatureRequirements: text("temperature_requirements"),
  sdsAvailable: boolean("sds_available"),
  calculation: jsonb("calculation"),
}, (t) => [uniqueIndex("cargo_enquiry_uq").on(t.enquiryId)]);

export const dangerousGoodsDetails = pgTable("dangerous_goods_details", {
  id: uuid("id").primaryKey().defaultRandom(),
  enquiryId: uuid("enquiry_id").notNull().references(() => enquiries.id, { onDelete: "cascade" }),
  productName: text("product_name"),
  description: text("description"),
  intendedUse: text("intended_use"),
  // All classification fields below are AS SUPPLIED BY THE CUSTOMER and unverified until a DG specialist signs off.
  unNumber: text("un_number"),
  properShippingName: text("proper_shipping_name"),
  hazardClass: text("hazard_class"),
  subsidiaryRisk: text("subsidiary_risk"),
  packingGroup: text("packing_group"),
  lithiumBattery: jsonb("lithium_battery"),
  infectiousSubstance: boolean("infectious_substance"),
  verificationStatus: text("verification_status").notNull().default("unverified"),
  verifiedBy: text("verified_by"),
  verifiedAt: ts("verified_at"),
}, (t) => [uniqueIndex("dg_enquiry_uq").on(t.enquiryId), index("dg_un_idx").on(t.unNumber)]);

export const shipmentRoutes = pgTable("shipment_routes", {
  id: uuid("id").primaryKey().defaultRandom(),
  enquiryId: uuid("enquiry_id").notNull().references(() => enquiries.id, { onDelete: "cascade" }),
  originCountry: text("origin_country"),
  originCity: text("origin_city"),
  destinationCountry: text("destination_country"),
  destinationCity: text("destination_city"),
  transportMode: text("transport_mode"),
  collectionRequired: boolean("collection_required"),
  customsClearanceRequired: boolean("customs_clearance_required"),
  finalDeliveryRequired: boolean("final_delivery_required"),
}, (t) => [
  uniqueIndex("route_enquiry_uq").on(t.enquiryId),
  index("route_countries_idx").on(t.originCountry, t.destinationCountry),
]);

export const escalations = pgTable("escalations", {
  id: uuid("id").primaryKey().defaultRandom(),
  enquiryId: uuid("enquiry_id").references(() => enquiries.id, { onDelete: "cascade" }),
  conversationId: uuid("conversation_id").references(() => conversations.id),
  team: team("team").notNull(),
  reason: text("reason").notNull(),
  status: escalationStatus("status").notNull().default("open"),
  assignedTo: text("assigned_to"),
  createdAt: created(),
  resolvedAt: ts("resolved_at"),
}, (t) => [index("escalations_status_idx").on(t.status, t.createdAt)]);

export const emailNotifications = pgTable("email_notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  enquiryId: uuid("enquiry_id").references(() => enquiries.id, { onDelete: "cascade" }),
  // Shipment notifications: the key (one per status) stops the same milestone being emailed twice.
  shipmentId: uuid("shipment_id").references((): AnyPgColumn => shipments.id, { onDelete: "cascade" }),
  notificationKey: text("notification_key"),
  toAddresses: text("to_addresses").array().notNull(),
  subject: text("subject").notNull(),
  bodyHtml: text("body_html").notNull(),
  bodyText: text("body_text").notNull(),
  status: emailStatus("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  providerId: text("provider_id"),
  createdAt: created(),
  sentAt: ts("sent_at"),
}, (t) => [
  index("email_status_idx").on(t.status, t.createdAt),
  uniqueIndex("email_shipment_notification_uq").on(t.shipmentId, t.notificationKey),
]);

export const regulatoryReferences = pgTable("regulatory_references", {
  id: text("id").primaryKey(),
  regulation: text("regulation").notNull(),
  sourceName: text("source_name").notNull(),
  edition: text("edition").notNull(),
  publicationDate: text("publication_date"),
  effectiveDate: text("effective_date").notNull(),
  expiryDate: text("expiry_date"),
  officialUrl: text("official_url").notNull(),
  licensingStatus: text("licensing_status").notNull(),
  permittedUsage: text("permitted_usage").notNull(),
  status: regStatus("status").notNull(),
  lastVerifiedAt: text("last_verified_at"),
  notes: text("notes"),
  createdAt: created(),
  updatedAt: updated(),
});

export const aiUsage = pgTable("ai_usage", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  totalTokens: integer("total_tokens"),
  latencyMs: integer("latency_ms"),
  ok: boolean("ok").notNull(),
  error: text("error"),
  createdAt: created(),
}, (t) => [index("ai_usage_created_idx").on(t.createdAt)]);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").notNull(),
  windowStart: ts("window_start").notNull(),
  count: integer("count").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.key, t.windowStart] })]);

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  entity: text("entity"),
  entityId: text("entity_id"),
  details: jsonb("details"),
  createdAt: created(),
}, (t) => [index("audit_entity_idx").on(t.entity, t.entityId)]);

// ── Shipment tracking ────────────────────────────────────────────────────────

export const adminRole = pgEnum("admin_role", ["admin", "staff", "viewer"]);
export const shipmentType = pgEnum("shipment_type", ["air_freight", "ocean_freight", "road_freight", "dangerous_goods", "other"]);
export const shipmentStatus = pgEnum("shipment_status", [
  "booking_confirmed", "shipment_received", "processing", "ready_for_dispatch", "departed_origin", "in_transit",
  "arrived_transit_hub", "arrived_destination", "customs_clearance", "ready_for_collection", "delivered",
  "delayed", "exception", "cancelled",
]);
// "default" = whatever TRACKING_PROVIDER is set to.
export const trackingProvider = pgEnum("tracking_provider", ["default", "17track", "cargoai", "direct", "manual"]);
// "mock" rows can only be created by the development provider and are never served as live data.
export const trackingSource = pgEnum("tracking_source", ["manual", "17track", "cargoai", "direct", "mock"]);
export const syncStatus = pgEnum("sync_status", ["success", "no_data", "subscribed", "skipped", "failed"]);

export const adminUsers = pgTable("admin_users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: adminRole("role").notNull().default("staff"),
  isActive: boolean("is_active").notNull().default(true),
  lastLoginAt: ts("last_login_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [uniqueIndex("admin_users_email_uq").on(sql`lower(${t.email})`)]);

export const adminSessions = pgTable("admin_sessions", {
  // SHA-256 of the cookie token: a leaked table does not leak usable sessions.
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id").notNull().references(() => adminUsers.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  createdAt: created(),
}, (t) => [index("admin_sessions_user_idx").on(t.userId), index("admin_sessions_expires_idx").on(t.expiresAt)]);

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updated(),
});

export const airlines = pgTable("airlines", {
  id: uuid("id").primaryKey().defaultRandom(),
  airlineName: text("airline_name").notNull(),
  airlineCode: text("airline_code").notNull(),
  trackingProvider: trackingProvider("tracking_provider").notNull().default("default"),
  // Three-digit IATA prefixes; empty = any prefix accepted.
  awbPrefixes: text("awb_prefixes").array().notNull().default(sql`'{}'::text[]`),
  // Mask for the full number: # is a digit, everything else is literal.
  awbFormat: text("awb_format").notNull().default("###-########"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  uniqueIndex("airlines_code_uq").on(t.airlineCode),
  check("airlines_code_ck", sql`${t.airlineCode} ~ '^[A-Z0-9]{2,3}$'`),
]);

/** One row per month (YYYYMM, kept in the original "year" column); an atomic upsert hands out numbers, so simultaneous creates can never collide. */
export const trackingCounters = pgTable("tracking_counters", {
  period: integer("year").primaryKey(),
  lastNumber: integer("last_number").notNull(),
});

export const shipments = pgTable("shipments", {
  id: uuid("id").primaryKey().defaultRandom(),
  trackingNumber: text("tracking_number").notNull(),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  customerName: text("customer_name").notNull(),
  customerCompany: text("customer_company"),
  customerEmail: text("customer_email"),
  customerPhone: text("customer_phone"),
  customerReference: text("customer_reference"),
  airlineId: uuid("airline_id").references(() => airlines.id, { onDelete: "restrict" }),
  // Master AWB. Several shipments may share one (consolidation); the House AWB then tells them apart.
  airlineAwb: text("airline_awb"),
  houseAwb: text("house_awb"),
  shipmentType: shipmentType("shipment_type").notNull().default("air_freight"),
  originCountry: text("origin_country").notNull(),
  origin: text("origin").notNull(),
  destinationCountry: text("destination_country").notNull(),
  destination: text("destination").notNull(),
  // Optional IATA codes: they let airline events be told apart as origin / transit hub / destination.
  originAirport: text("origin_airport"),
  destinationAirport: text("destination_airport"),
  bookingDate: date("booking_date").notNull(),
  estimatedArrival: date("estimated_arrival"),
  // Latest arrival estimate reported by the airline; shown as an estimate, never as an event.
  airlineEta: ts("airline_eta"),
  currentStatus: shipmentStatus("current_status").notNull().default("booking_confirmed"),
  description: text("description"),
  // Never returned by the public API.
  internalNotes: text("internal_notes"),
  notifyCustomer: boolean("notify_customer").notNull().default(true),
  isTest: boolean("is_test").notNull().default(false),
  lastEventAt: ts("last_event_at"),
  lastSyncedAt: ts("last_synced_at"),
  nextSyncAt: ts("next_sync_at"),
  syncFailures: integer("sync_failures").notNull().default(0),
  createdBy: uuid("created_by").references(() => adminUsers.id, { onDelete: "set null" }),
  deletedAt: ts("deleted_at"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  uniqueIndex("shipments_tracking_number_uq").on(t.trackingNumber),
  uniqueIndex("shipments_house_awb_uq").on(t.airlineAwb, t.houseAwb).where(sql`${t.houseAwb} is not null and ${t.deletedAt} is null`),
  index("shipments_awb_idx").on(t.airlineAwb),
  index("shipments_status_idx").on(t.currentStatus),
  index("shipments_airline_idx").on(t.airlineId),
  index("shipments_customer_idx").on(t.customerId),
  index("shipments_booking_idx").on(t.bookingDate),
  index("shipments_next_sync_idx").on(t.nextSyncAt),
  check("shipments_tracking_number_ck", sql`${t.trackingNumber} ~ '^TRN-[0-9]{4}(0[1-9]|1[0-2])?-[0-9]{5,}$'`),
]);

export const trackingEvents = pgTable("tracking_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  shipmentId: uuid("shipment_id").notNull().references(() => shipments.id, { onDelete: "cascade" }),
  // Null = informational airline message that does not change the shipment status.
  status: shipmentStatus("status"),
  location: text("location"),
  eventDescription: text("event_description").notNull(),
  remarks: text("remarks"),
  // Local date and time where the event happened, with its UTC offset ("+01:00"); occurred_at is used for ordering.
  eventDate: date("event_date").notNull(),
  eventTime: time("event_time"),
  utcOffset: text("utc_offset"),
  occurredAt: ts("occurred_at").notNull(),
  source: trackingSource("source").notNull(),
  customerVisible: boolean("customer_visible").notNull().default(true),
  externalEventId: text("external_event_id"),
  createdBy: uuid("created_by").references(() => adminUsers.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => [
  index("tracking_events_shipment_idx").on(t.shipmentId, t.occurredAt),
  uniqueIndex("tracking_events_external_uq").on(t.shipmentId, t.externalEventId),
]);

export const shipmentSegments = pgTable("shipment_segments", {
  id: uuid("id").primaryKey().defaultRandom(),
  shipmentId: uuid("shipment_id").notNull().references(() => shipments.id, { onDelete: "cascade" }),
  airlineId: uuid("airline_id").references(() => airlines.id, { onDelete: "restrict" }),
  // Set when this leg travels on a different AWB from the shipment's own.
  airlineAwb: text("airline_awb"),
  origin: text("origin").notNull(),
  destination: text("destination").notNull(),
  flightNumber: text("flight_number"),
  departureDate: ts("departure_date"),
  departureActual: boolean("departure_actual").notNull().default(false),
  arrivalDate: ts("arrival_date"),
  arrivalActual: boolean("arrival_actual").notNull().default(false),
  segmentStatus: text("segment_status").notNull().default("planned"),
  source: trackingSource("source").notNull().default("manual"),
  externalKey: text("external_key"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [
  index("segments_shipment_idx").on(t.shipmentId, t.departureDate),
  index("segments_awb_idx").on(t.airlineAwb),
  uniqueIndex("segments_external_uq").on(t.shipmentId, t.externalKey),
  check("segments_status_ck", sql`${t.segmentStatus} in ('planned', 'departed', 'arrived', 'cancelled')`),
]);

export const trackingSyncLogs = pgTable("tracking_sync_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  shipmentId: uuid("shipment_id").references(() => shipments.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  trigger: text("trigger").notNull(),
  syncStatus: syncStatus("sync_status").notNull(),
  eventsAdded: integer("events_added").notNull().default(0),
  errorMessage: text("error_message"),
  syncedAt: ts("synced_at").notNull().defaultNow(),
}, (t) => [index("sync_logs_shipment_idx").on(t.shipmentId, t.syncedAt), index("sync_logs_status_idx").on(t.syncStatus, t.syncedAt)]);

/** AWBs already registered with a provider. Registration costs credits, and shipments can share an AWB. */
export const trackingRegistrations = pgTable("tracking_registrations", {
  provider: trackingSource("provider").notNull(),
  awb: text("awb").notNull(),
  registeredAt: ts("registered_at").notNull().defaultNow(),
  expiresAt: ts("expires_at"),
}, (t) => [primaryKey({ columns: [t.provider, t.awb] })]);
