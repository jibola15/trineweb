import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { config, type Region, type Team } from "../config.js";
import { getDb } from "../db/client.js";
import * as t from "../db/schema.js";
import { escalationEmail } from "../email/template.js";
import { sendEmail } from "../email/send.js";
import type { Draft } from "./draft.js";

export const ESCALATION_REASONS = [
  "formal_quotation_requested", "dg_classification_needs_verification", "specialist_dg_assistance_requested",
  "special_packaging_required", "regulatory_review_required", "service_outside_confirmed_capabilities",
  "ai_cannot_answer_confidently", "customer_requested_human", "management_approval_required", "unresolved_issue",
  "general_enquiry",
] as const;
export type EscalationReason = (typeof ESCALATION_REASONS)[number];

export interface SubmitInput {
  region: Region;
  conversationId?: string;
  draft: Draft;
  reason: EscalationReason;
  quoteRequested: boolean;
  summary: string;
  recommendedNextAction: string;
  preliminaryAssessment?: string;
  source: "chat" | "fallback_form";
  transcript?: { role: string; content: string }[];
}

export interface SubmitResult {
  submitted: boolean;
  reference?: string;
  saved: boolean;
  emailed: boolean;
  emailQueuedForRetry: boolean;
  error?: string;
}

const yy = () => String(new Date().getUTCFullYear()).slice(-2);
export const formatReference = (region: Region, seq: number) => `TRN-${region.toUpperCase()}-${yy()}-${String(seq).padStart(6, "0")}`;
/** Used only if the database is unreachable; the 'X' marks it as not yet in the database. */
export const fallbackReference = (region: Region) => `TRN-${region.toUpperCase()}-${yy()}-X${randomBytes(4).toString("hex").toUpperCase().slice(0, 6)}`;

export function teamFor(category: string | undefined, reason: EscalationReason, isDg: boolean): Team {
  if (reason === "customer_requested_human" || reason === "general_enquiry") return isDg ? "dg" : "general";
  if (["dg_classification_needs_verification", "specialist_dg_assistance_requested", "special_packaging_required", "regulatory_review_required"].includes(reason)) return "dg";
  if (reason === "formal_quotation_requested" || category === "quotation") return "sales";
  if (reason === "ai_cannot_answer_confidently" || reason === "unresolved_issue") return isDg ? "dg" : "technical";
  if (category === "freight" || category === "customs") return "freight";
  if (isDg) return "dg";
  return "sales";
}

export async function submitEnquiry(input: SubmitInput): Promise<SubmitResult> {
  const d = input.draft, c = d.customer ?? {}, g = d.cargo ?? {}, dg = d.dangerous_goods ?? {}, r = d.route ?? {};
  const isDg = d.enquiry_category === "dangerous_goods" || dg.is_dangerous_goods === "yes";
  const category = input.reason === "customer_requested_human" && !d.enquiry_category ? "human_request" : d.enquiry_category ?? (isDg ? "dangerous_goods" : "general");
  const team = teamFor(category, input.reason, isDg);
  const reasonText = input.reason.replace(/_/g, " ");

  let reference: string | undefined;
  let enquiryId: string | undefined;
  let emailRowId: string | undefined;
  let saved = false;
  let dbError: string | undefined;

  try {
    const db = await getDb();
    const seq = await db.execute(sql`select nextval('enquiry_ref_seq') as n`);
    const n = Number((seq as unknown as { rows: { n: string }[] }).rows[0]!.n);
    reference = formatReference(input.region, n);

    // Customer: match on email (case-insensitive), else create.
    let customerId: string | undefined;
    const existing = c.email ? await db.select({ id: t.customers.id }).from(t.customers).where(sql`lower(${t.customers.email}) = ${c.email.toLowerCase()}`).limit(1) : [];
    const customerValues = {
      fullName: c.full_name, company: c.company, email: c.email, phone: c.phone, country: c.country,
      contactPreference: c.contact_preference, // Only the fallback form has a consent box; Jibz does not ask, so nothing is recorded for chat.
      consentAt: input.source === "fallback_form" ? new Date() : undefined, updatedAt: new Date(),
    };
    if (existing[0]) {
      customerId = existing[0].id;
      const update = Object.fromEntries(Object.entries(customerValues).filter(([, v]) => v !== undefined));
      await db.update(t.customers).set(update).where(eq(t.customers.id, customerId));
    } else {
      const [row] = await db.insert(t.customers).values(customerValues).returning({ id: t.customers.id });
      customerId = row!.id;
    }

    const [enq] = await db.insert(t.enquiries).values({
      reference, region: input.region, conversationId: input.conversationId, customerId,
      category: category as (typeof t.enquiryCategory.enumValues)[number],
      status: "escalated", isDangerousGoods: isDg, quoteRequested: input.quoteRequested,
      requestedServices: d.services_required ?? [], cargoDescription: g.description ?? dg.product_name,
      requiredShipDate: r.required_ship_date, comments: d.additional_comments, summary: input.summary,
      escalationReason: reasonText, recommendedNextAction: input.recommendedNextAction,
      aiPreliminaryAssessment: input.preliminaryAssessment, source: input.source,
    }).returning({ id: t.enquiries.id });
    enquiryId = enq!.id;

    await db.insert(t.enquiryCargoDetails).values({
      enquiryId, physicalState: g.physical_state, quantity: g.quantity, numberOfPackages: g.number_of_packages,
      netWeightKg: g.net_weight_kg?.toString(), grossWeightKg: g.gross_weight_kg?.toString(),
      dimensions: g.dimensions ? { text: g.dimensions } : null, packageType: g.package_type,
      existingPackaging: g.existing_packaging, temperatureRequirements: g.temperature_requirements,
      sdsAvailable: g.sds_available, calculation: d.shipment_calculation ?? null,
    });
    if (isDg || dg.product_name || dg.un_number_customer_supplied) {
      await db.insert(t.dangerousGoodsDetails).values({
        enquiryId, productName: dg.product_name, description: g.description, intendedUse: dg.intended_use,
        unNumber: dg.un_number_customer_supplied, properShippingName: dg.proper_shipping_name_customer_supplied,
        hazardClass: dg.hazard_class_customer_supplied, subsidiaryRisk: dg.subsidiary_risk_customer_supplied,
        packingGroup: dg.packing_group_customer_supplied, lithiumBattery: dg.lithium_battery ?? null,
        infectiousSubstance: dg.infectious_substance,
      });
    }
    await db.insert(t.shipmentRoutes).values({
      enquiryId, originCountry: r.origin_country, originCity: r.origin_city, destinationCountry: r.destination_country,
      destinationCity: r.destination_city, transportMode: r.transport_mode, collectionRequired: r.collection_required,
      customsClearanceRequired: r.customs_clearance_required, finalDeliveryRequired: r.final_delivery_required,
    });
    await db.insert(t.escalations).values({ enquiryId, conversationId: input.conversationId, team, reason: reasonText });
    if (input.conversationId) {
      await db.update(t.conversations).set({
        customerId, updatedAt: new Date(),
        ...(input.reason === "customer_requested_human" ? { status: "awaiting_human" as const } : {}),
      }).where(eq(t.conversations.id, input.conversationId));
    }
    await db.insert(t.auditLogs).values({ actor: "jibz", action: "enquiry.created", entity: "enquiry", entityId: enquiryId, details: { reference, team, reason: input.reason, source: input.source } });
    saved = true;
  } catch (e) {
    dbError = (e as Error).message;
    console.error("[submitEnquiry] database error", e);
    reference ??= fallbackReference(input.region);
    // A partially written enquiry still has a reference in the DB; keep it so the email matches.
  }
  reference ??= fallbackReference(input.region);

  const mail = escalationEmail({
    reference, region: input.region, category, reason: reasonText, recommendedNextAction: input.recommendedNextAction,
    summary: input.summary, preliminaryAssessment: input.preliminaryAssessment, quoteRequested: input.quoteRequested,
    draft: d, transcript: input.transcript, databaseSaved: saved,
  });
  const to = config.recipients(team);

  if (saved && enquiryId) {
    try {
      const db = await getDb();
      const [row] = await db.insert(t.emailNotifications).values({ enquiryId, toAddresses: to, subject: mail.subject, bodyHtml: mail.html, bodyText: mail.text }).returning({ id: t.emailNotifications.id });
      emailRowId = row!.id;
    } catch (e) { console.error("[submitEnquiry] could not queue email", e); }
  }

  const sent = await sendEmail({ to, subject: mail.subject, html: mail.html, text: mail.text, replyTo: mail.replyTo });
  if (emailRowId) {
    try {
      const db = await getDb();
      await db.update(t.emailNotifications).set(sent.ok
        ? { status: "sent", attempts: 1, providerId: sent.id, sentAt: new Date() }
        : { status: "failed", attempts: 1, lastError: sent.error }).where(eq(t.emailNotifications.id, emailRowId));
    } catch (e) { console.error("[submitEnquiry] could not update email status", e); }
  }
  if (!sent.ok) console.error("[submitEnquiry] email failed", sent.error);

  const submitted = saved || sent.ok;
  return {
    submitted,
    reference: submitted ? reference : undefined,
    saved,
    emailed: sent.ok,
    emailQueuedForRetry: !sent.ok && Boolean(emailRowId),
    error: submitted ? undefined : `Could not save or send the enquiry (${dbError ?? "database unavailable"}; ${sent.ok ? "" : sent.error})`,
  };
}
