// Stage 1 schema. Stage 2–3 tables (admin_users, roles, uploaded_documents, quotations,
// quotation_items, knowledge_base, knowledge_sources, regulatory_reviews) are added in later migrations.
import { sql } from "drizzle-orm";
import {
  boolean, index, integer, jsonb, numeric, pgEnum, pgSequence, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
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
}, (t) => [index("email_status_idx").on(t.status, t.createdAt)]);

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
