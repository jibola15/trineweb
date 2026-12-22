import { z } from "zod";

const str = (max = 300) => z.string().trim().min(1).max(max);
const bool = z.boolean();

export const SERVICES = [
  "dg_classification", "un_packaging", "packaging_inspection", "marking", "labelling", "documentation",
  "shippers_declaration", "air_freight", "sea_freight", "road_transport", "customs_clearance",
  "door_to_door", "full_dg_logistics", "dg_consulting", "other",
] as const;

export const CATEGORIES = ["dangerous_goods", "freight", "quotation", "customs", "general", "human_request"] as const;

export const CustomerSchema = z.object({
  full_name: str(120),
  company: str(160),
  email: z.string().trim().toLowerCase().email().max(200),
  phone: z.string().trim().regex(/^[+()\d][\d\s()+\-.]{5,24}$/, "Invalid phone number"),
  country: str(80),
  contact_preference: z.enum(["email", "phone", "whatsapp"]),
}).partial();

export const CargoSchema = z.object({
  description: str(600),
  physical_state: z.enum(["liquid", "solid", "gas", "mixed", "unknown"]),
  quantity: str(120),
  number_of_packages: z.number().int().min(1).max(100000),
  net_weight_kg: z.number().positive().max(1_000_000),
  gross_weight_kg: z.number().positive().max(1_000_000),
  dimensions: str(300),
  package_type: str(160),
  existing_packaging: str(300),
  temperature_requirements: str(160),
  sds_available: bool,
}).partial();

/** Everything here is AS STATED BY THE CUSTOMER (or their SDS). Jibz must never fill these in itself. */
export const DangerousGoodsSchema = z.object({
  is_dangerous_goods: z.enum(["yes", "no", "unsure"]),
  product_name: str(200),
  intended_use: str(300),
  un_number_customer_supplied: z.string().trim().toUpperCase().regex(/^(UN|NA|ID)?\s?\d{4}$/, "UN number must look like UN1234"),
  proper_shipping_name_customer_supplied: str(200),
  hazard_class_customer_supplied: z.string().trim().max(20),
  subsidiary_risk_customer_supplied: z.string().trim().max(40),
  packing_group_customer_supplied: z.enum(["I", "II", "III", "not_applicable", "unknown"]),
  infectious_substance: bool,
  lithium_battery: z.object({
    chemistry: z.enum(["lithium_ion", "lithium_metal", "unknown"]),
    configuration: z.enum(["standalone", "packed_with_equipment", "contained_in_equipment", "unknown"]),
    watt_hours_or_lithium_content: str(80),
    un38_3_test_summary: z.enum(["yes", "no", "unknown"]),
    damaged_or_defective: z.enum(["yes", "no", "unknown"]),
  }).partial(),
}).partial();

export const RouteSchema = z.object({
  origin_country: str(80),
  origin_city: str(80),
  destination_country: str(80),
  destination_city: str(80),
  transport_mode: z.enum(["air", "sea", "road", "multimodal", "undecided"]),
  required_ship_date: str(60),
  collection_required: bool,
  customs_clearance_required: bool,
  final_delivery_required: bool,
}).partial();

export const DraftSchema = z.object({
  enquiry_category: z.enum(CATEGORIES),
  customer: CustomerSchema,
  cargo: CargoSchema,
  dangerous_goods: DangerousGoodsSchema,
  route: RouteSchema,
  services_required: z.array(z.enum(SERVICES)).max(15),
  additional_comments: str(1500),
  shipment_calculation: z.record(z.string(), z.unknown()),
}).partial();

export type Draft = z.infer<typeof DraftSchema>;

/** Deep-merge a validated patch into the draft; arrays are unioned, nulls/undefined ignored. */
export function mergeDraft(base: Draft, patch: Draft): Draft {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === null) continue;
    const cur = out[k];
    if (Array.isArray(v)) out[k] = [...new Set([...(Array.isArray(cur) ? cur : []), ...v])];
    else if (typeof v === "object" && cur && typeof cur === "object" && !Array.isArray(cur)) out[k] = mergeDraft(cur as Draft, v as Draft);
    else out[k] = v;
  }
  return out as Draft;
}

/** Field-level validation that keeps the valid parts of a patch and reports the invalid ones (so one bad phone number doesn't drop everything). */
export function sanitizePatch(raw: unknown): { patch: Draft; errors: string[] } {
  const full = DraftSchema.safeParse(raw);
  if (full.success) return { patch: full.data, errors: [] };
  const errors = full.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  // Remove offending leaf paths and retry once.
  const clone = structuredClone(raw ?? {}) as Record<string, unknown>;
  for (const i of full.error.issues) {
    let node: Record<string, unknown> | undefined = clone;
    for (let j = 0; j < i.path.length - 1 && node; j++) node = node[i.path[j] as string] as Record<string, unknown> | undefined;
    const last = i.path.at(-1);
    if (node && last !== undefined) {
      if (Array.isArray(node)) node.splice(Number(last), 1);
      else delete node[last as string];
    }
  }
  const retry = DraftSchema.safeParse(clone);
  return { patch: retry.success ? retry.data : {}, errors: retry.success ? errors : [...errors, "patch rejected"] };
}

/** What is still worth asking for, by category. Jibz uses this to avoid re-asking and to ask progressively. */
export function missingFields(d: Draft): string[] {
  const m: string[] = [];
  const c = d.customer ?? {}, g = d.cargo ?? {}, r = d.route ?? {}, dg = d.dangerous_goods ?? {};
  if (!c.full_name) m.push("customer.full_name");
  if (!c.email && !c.phone) m.push("customer.email or customer.phone");
  if (!d.enquiry_category) m.push("enquiry_category");
  const isDg = d.enquiry_category === "dangerous_goods" || dg.is_dangerous_goods === "yes";
  const isShipment = isDg || ["freight", "quotation", "customs"].includes(d.enquiry_category ?? "");
  if (isShipment) {
    if (!g.description && !dg.product_name) m.push("cargo.description");
    if (!r.origin_country) m.push("route.origin_country");
    if (!r.destination_country) m.push("route.destination_country");
    if (!r.transport_mode) m.push("route.transport_mode");
    if (!g.quantity && !g.number_of_packages) m.push("cargo.quantity or cargo.number_of_packages");
    if (!g.gross_weight_kg) m.push("cargo.gross_weight_kg");
    if (!g.dimensions) m.push("cargo.dimensions");
  }
  if (isDg) {
    if (!g.physical_state) m.push("cargo.physical_state");
    if (!dg.un_number_customer_supplied) m.push("dangerous_goods.un_number_customer_supplied (ok if unknown)");
    if (g.sds_available === undefined) m.push("cargo.sds_available");
    if (/lithium|batter/i.test(`${g.description ?? ""} ${dg.product_name ?? ""}`)) {
      const lb = dg.lithium_battery ?? {};
      if (!lb.chemistry) m.push("dangerous_goods.lithium_battery.chemistry");
      if (!lb.configuration) m.push("dangerous_goods.lithium_battery.configuration");
      if (!lb.watt_hours_or_lithium_content) m.push("dangerous_goods.lithium_battery.watt_hours_or_lithium_content");
    }
  }
  if (!d.services_required?.length) m.push("services_required");
  return m;
}
