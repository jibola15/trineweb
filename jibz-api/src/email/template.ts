import type { Draft } from "../enquiry/draft.js";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const yn = (b?: boolean) => (b === undefined ? "" : b ? "Yes" : "No");

export interface EscalationEmailInput {
  reference: string;
  region: "ng" | "uk";
  category: string;
  reason: string;
  recommendedNextAction: string;
  summary: string;
  preliminaryAssessment?: string;
  quoteRequested: boolean;
  draft: Draft;
  transcript?: { role: string; content: string; at?: string }[];
  databaseSaved: boolean;
}

export function escalationEmail(i: EscalationEmailInput) {
  const d = i.draft, c = d.customer ?? {}, g = d.cargo ?? {}, dg = d.dangerous_goods ?? {}, r = d.route ?? {}, lb = dg.lithium_battery;
  const rows: [string, unknown][] = [
    ["Enquiry reference", i.reference],
    ["Site", i.region === "uk" ? "United Kingdom" : "Nigeria"],
    ["Category", i.category],
    ["Quotation requested", i.quoteRequested ? "Yes" : "No"],
    ["Customer name", c.full_name], ["Company", c.company], ["Email", c.email], ["Telephone", c.phone],
    ["Country", c.country], ["Contact preference", c.contact_preference],
    ["Cargo description", g.description ?? dg.product_name], ["Intended use", dg.intended_use],
    ["UN number (customer-supplied, unverified)", dg.un_number_customer_supplied],
    ["Proper Shipping Name (customer-supplied)", dg.proper_shipping_name_customer_supplied],
    ["DG class (customer-supplied)", dg.hazard_class_customer_supplied],
    ["Subsidiary risk (customer-supplied)", dg.subsidiary_risk_customer_supplied],
    ["Packing Group (customer-supplied)", dg.packing_group_customer_supplied],
    ["Lithium battery", lb ? Object.entries(lb).map(([k, v]) => `${k}: ${v}`).join("; ") : ""],
    ["Infectious substance", yn(dg.infectious_substance)],
    ["Physical state", g.physical_state], ["Quantity", g.quantity], ["Number of packages", g.number_of_packages],
    ["Net weight (kg)", g.net_weight_kg], ["Gross weight (kg)", g.gross_weight_kg], ["Package dimensions", g.dimensions],
    ["Package type", g.package_type], ["Existing packaging", g.existing_packaging], ["Temperature requirements", g.temperature_requirements],
    ["SDS available", yn(g.sds_available)],
    ["Origin", [r.origin_city, r.origin_country].filter(Boolean).join(", ")],
    ["Destination", [r.destination_city, r.destination_country].filter(Boolean).join(", ")],
    ["Shipping mode", r.transport_mode], ["Required shipping date", r.required_ship_date],
    ["Collection required", yn(r.collection_required)], ["Customs clearance required", yn(r.customs_clearance_required)],
    ["Final delivery required", yn(r.final_delivery_required)],
    ["Required services", (d.services_required ?? []).join(", ")],
    ["Uploaded SDS reference", "— (SDS upload arrives in Stage 2; ask the customer to email it quoting the reference)"],
    ["Preliminary calculation", d.shipment_calculation ? JSON.stringify(d.shipment_calculation) : ""],
    ["Additional comments", d.additional_comments],
  ];
  const filled = rows.filter(([, v]) => v !== undefined && v !== null && v !== "");
  const subject = `[Jibz] ${i.reference} — ${i.category.replace(/_/g, " ")}${i.quoteRequested ? " — quote request" : ""}${c.company ? ` — ${c.company}` : c.full_name ? ` — ${c.full_name}` : ""}`;
  const warn = i.databaseSaved ? "" : "⚠ This enquiry could NOT be saved to the database (temporary fallback reference). This email is the only record — please file it manually.";
  const transcript = (i.transcript ?? []).filter((m) => m.role === "user" || m.role === "assistant");

  const text = [
    warn,
    `Reason for escalation: ${i.reason}`,
    `Recommended next action: ${i.recommendedNextAction}`,
    "",
    ...filled.map(([k, v]) => `${k}: ${v}`),
    "",
    `Conversation summary:\n${i.summary}`,
    i.preliminaryAssessment ? `\nAI PRELIMINARY ASSESSMENT (not verified — not a compliance decision):\n${i.preliminaryAssessment}` : "",
    transcript.length ? `\nTranscript:\n${transcript.map((m) => `${m.role === "user" ? "Customer" : "Jibz"}: ${m.content}`).join("\n")}` : "",
  ].filter((l) => l !== undefined).join("\n");

  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#111;max-width:720px">
${warn ? `<p style="background:#fff4e5;border:1px solid #f5a623;padding:10px;border-radius:6px"><b>${esc(warn)}</b></p>` : ""}
<h2 style="margin:0 0 4px;color:#146ef5">${esc(i.reference)}</h2>
<p style="margin:0 0 16px;color:#555">New enquiry from Jibz – Trine Logistics AI Assistant</p>
<p><b>Reason for escalation:</b> ${esc(i.reason)}<br><b>Recommended next action:</b> ${esc(i.recommendedNextAction)}</p>
<table cellpadding="6" style="border-collapse:collapse;width:100%;font-size:14px">
${filled.map(([k, v]) => `<tr><td style="border:1px solid #e0e6eb;background:#f7f7f7;width:38%"><b>${esc(k)}</b></td><td style="border:1px solid #e0e6eb">${esc(v)}</td></tr>`).join("\n")}
</table>
<h3>Conversation summary</h3><p style="white-space:pre-wrap">${esc(i.summary)}</p>
${i.preliminaryAssessment ? `<h3>AI preliminary assessment</h3><p style="color:#b00;font-size:13px"><b>Not verified. Not a compliance decision. Must be checked by a qualified DG specialist.</b></p><p style="white-space:pre-wrap">${esc(i.preliminaryAssessment)}</p>` : ""}
${transcript.length ? `<h3>Transcript</h3>${transcript.map((m) => `<p style="margin:4px 0"><b>${m.role === "user" ? "Customer" : "Jibz"}:</b> ${esc(m.content).replace(/\n/g, "<br>")}</p>`).join("")}` : ""}
</body></html>`;
  return { subject, html, text, replyTo: c.email };
}
