import { describe, expect, it } from "vitest";
import { calculateShipment } from "../src/calc/shipment.js";
import { getRegulatoryStatus } from "../src/regulatory/references.js";
import { extractOptions, guardReply } from "../src/agent/guards.js";
import { mergeDraft, missingFields, sanitizePatch } from "../src/enquiry/draft.js";
import { searchKb } from "../src/kb/search.js";
import { toolDefinitions } from "../src/agent/tools.js";
import { formatReference, teamFor } from "../src/enquiry/submit.js";

describe("shipment calculator", () => {
  it("air: volumetric beats actual weight", () => {
    const r = calculateShipment({ mode: "air", packages: [{ length_cm: 100, width_cm: 80, height_cm: 60, quantity: 2 }], total_gross_weight_kg: 50 }, 6000);
    expect(r.cargo_volume_cbm).toBe(0.96);
    expect(r.volumetric_weight_kg).toBe(160);
    expect(r.chargeable_weight_kg).toBe(160);
    expect(r.basis).toBe("volumetric weight");
    expect(String(r.disclaimer)).toMatch(/Preliminary/);
  });
  it("air: custom divisor and per-line weights", () => {
    const r = calculateShipment({ mode: "air", packages: [{ length_cm: 50, width_cm: 50, height_cm: 50, quantity: 4, weight_kg_each: 40 }], volumetric_divisor: 5000 }, 6000);
    expect(r.volumetric_weight_kg).toBe(100);
    expect(r.actual_gross_weight_kg).toBe(160);
    expect(r.chargeable_weight_kg).toBe(160);
  });
  it("sea: cbm and W/M", () => {
    const r = calculateShipment({ mode: "sea", packages: [{ length_cm: 120, width_cm: 100, height_cm: 100, quantity: 3 }], total_gross_weight_kg: 2500 }, 6000);
    expect(r.cargo_volume_cbm).toBe(3.6);
    expect(r.revenue_tons_wm).toBe(3.6);
  });
  it("rejects bad input", () => {
    expect(() => calculateShipment({ mode: "air", packages: [{ length_cm: -1, width_cm: 1, height_cm: 1, quantity: 1 }] }, 6000)).toThrow();
    expect(() => calculateShipment({ mode: "air", packages: [] }, 6000)).toThrow();
  });
});

describe("regulatory references", () => {
  it("uses the 67th edition as Trine's verified reference", () => {
    const s = getRegulatoryStatus("IATA_DGR", "2026-12-22");
    expect(s.edition_in_force_by_date?.edition).toMatch(/67th/);
    expect(s.trine_verified_current?.edition).toMatch(/67th/);
    expect(s.upcoming_editions).toHaveLength(0);
    expect(s.warnings).toHaveLength(0);
  });
  it("still uses the 67th edition in 2027", () => {
    const s = getRegulatoryStatus("IATA_DGR", "2027-03-01");
    expect(s.trine_verified_current?.edition).toMatch(/67th/);
    expect(s.edition_in_force_by_date?.edition).toMatch(/67th/);
    expect(s.warnings).toHaveLength(0);
  });
  it("warns if a newer edition is added but not yet verified", () => {
    const refs = [
      { id: "a", regulation: "IATA_DGR" as const, sourceName: "IATA DGR", edition: "67th", effectiveDate: "2026-01-01", officialUrl: "x", licensingStatus: "public_reference_only" as const, permittedUsage: "", status: "current" as const },
      { id: "b", regulation: "IATA_DGR" as const, sourceName: "IATA DGR", edition: "68th", effectiveDate: "2027-01-01", officialUrl: "x", licensingStatus: "public_reference_only" as const, permittedUsage: "", status: "pending_verification" as const },
    ];
    const s = getRegulatoryStatus("IATA_DGR", "2027-01-05", refs);
    expect(s.verification_overdue).toContain("68th");
    expect(s.warnings.join(" ")).toMatch(/not yet been verified/);
  });
});

describe("guards", () => {
  it("flags UN numbers the customer never gave", () => {
    const g = guardReply("This is probably UN1263 paint.", "I want to ship paint");
    expect(g.flags[0]).toMatch(/unverified_un_numbers:1263/);
    expect(g.text).toMatch(/not a classification/);
  });
  it("allows UN numbers the customer supplied", () => {
    expect(guardReply("You said UN 1993.", "it is UN1993").flags).toHaveLength(0);
  });
  it("flags prices", () => {
    expect(guardReply("That will cost about $450.", "how much?").flags).toContain("money_amount");
    expect(guardReply("Around 300,000 naira", "price?").flags).toContain("money_amount");
    expect(guardReply("Gross weight 450 kg", "how heavy").flags).toHaveLength(0);
  });
  it("extracts quick replies", () => {
    const o = extractOptions("Hello!\n[[options: Ship DG | Get a quote | Talk to a person]]");
    expect(o.text).toBe("Hello!");
    expect(o.options).toEqual(["Ship DG", "Get a quote", "Talk to a person"]);
  });
});

describe("enquiry draft", () => {
  it("keeps valid fields when one is invalid", () => {
    const { patch, errors } = sanitizePatch({ customer: { full_name: "Ada", phone: "not-a-phone" }, route: { origin_country: "UK" } });
    expect(patch.customer?.full_name).toBe("Ada");
    expect(patch.customer?.phone).toBeUndefined();
    expect(patch.route?.origin_country).toBe("UK");
    expect(errors[0]).toMatch(/phone/);
  });
  it("rejects malformed UN numbers", () => {
    expect(sanitizePatch({ dangerous_goods: { un_number_customer_supplied: "12" } }).errors.length).toBe(1);
    expect(sanitizePatch({ dangerous_goods: { un_number_customer_supplied: "un 1993" } }).patch.dangerous_goods?.un_number_customer_supplied).toBe("UN 1993");
  });
  it("merges deeply and unions services", () => {
    const d = mergeDraft({ customer: { full_name: "Ada" }, services_required: ["labelling"] }, { customer: { email: "a@b.co" }, services_required: ["labelling", "air_freight"] });
    expect(d).toEqual({ customer: { full_name: "Ada", email: "a@b.co" }, services_required: ["labelling", "air_freight"] });
  });
  it("asks lithium questions only for batteries", () => {
    const m = missingFields({ enquiry_category: "dangerous_goods", cargo: { description: "lithium ion batteries" } });
    expect(m).toContain("dangerous_goods.lithium_battery.watt_hours_or_lithium_content");
    expect(missingFields({ enquiry_category: "dangerous_goods", cargo: { description: "paint" } }).join()).not.toMatch(/lithium/);
  });
});

describe("knowledge base", () => {
  it("finds lithium guidance", () => expect(searchKb("can you ship lithium batteries by air?", "ng")[0]?.id).toBe("dg-lithium-batteries"));
  it("region filtering", () => {
    expect(searchKb("contact phone number", "uk").map((e) => e.id)).toContain("contact-uk");
    expect(searchKb("contact phone number", "uk").map((e) => e.id)).not.toContain("contact-ng");
  });
  it("finds capability status for warehousing", () => expect(searchKb("do you offer warehousing", "ng")[0]?.id).toBe("capabilities-status"));
});

describe("tool schemas", () => {
  it("are plain JSON schema objects", () => {
    const defs = toolDefinitions();
    expect(defs.map((d) => d.name)).toEqual(["search_knowledge_base", "get_service_information", "retrieve_regulatory_reference", "calculate_shipment_volume", "capture_enquiry_details", "submit_enquiry"]);
    for (const d of defs) { expect(d.parameters.type).toBe("object"); expect(d.parameters.$schema).toBeUndefined(); }
  });
});

describe("references & routing", () => {
  it("formats references", () => expect(formatReference("ng", 42)).toMatch(/^TRN-NG-\d{2}-000042$/));
  it("routes to the right team", () => {
    expect(teamFor("dangerous_goods", "dg_classification_needs_verification", true)).toBe("dg");
    expect(teamFor("quotation", "formal_quotation_requested", false)).toBe("sales");
    expect(teamFor("freight", "service_outside_confirmed_capabilities", false)).toBe("freight");
    expect(teamFor(undefined, "customer_requested_human", false)).toBe("general");
  });
});

describe("knowledge base ranking", () => {
  it("contact questions find contact details, not UN-number FAQ", () => {
    expect(searchKb("what is your phone number", "uk")[0]?.id).toBe("contact-uk");
    expect(searchKb("how do I call you", "ng")[0]?.id).toBe("contact-ng");
    expect(searchKb("I don't know the UN number", "ng")[0]?.id).toBe("faq-un-unknown");
  });
});

describe("tool schema portability", () => {
  it("only uses provider-safe keywords and keeps descriptions", () => {
    const allowed = new Set(["type", "description", "properties", "required", "items", "enum", "minimum", "maximum", "minItems", "maxItems", "anyOf", "nullable"]);
    const walk = (n: unknown): void => {
      if (Array.isArray(n)) return n.forEach(walk);
      if (!n || typeof n !== "object") return;
      for (const [k, v] of Object.entries(n)) {
        expect(allowed.has(k), `unexpected keyword ${k}`).toBe(true);
        if (k === "properties") Object.values(v as object).forEach(walk); else walk(v);
      }
    };
    const defs = toolDefinitions();
    defs.forEach((d) => walk(d.parameters));
    const submit = defs.find((d) => d.name === "submit_enquiry")!.parameters as { properties: Record<string, { description?: string }>; required: string[] };
    expect(submit.required).toContain("customer_consent");
    expect(submit.properties.customer_consent!.description).toMatch(/consent|agreed/);
  });
});
