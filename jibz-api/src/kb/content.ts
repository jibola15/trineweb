/**
 * Jibz company knowledge base — Stage 1 (file-based; moves to the admin-editable knowledge_base table in Stage 3).
 *
 * Sources:
 *  - "website:ng" / "website:uk" — text published on trinelogistics.com (Nigeria.html / uk.html), May 2026.
 *  - "trine-draft" — general guidance written independently for Jibz. NOT IATA/ICAO/IMDG text. Each entry is
 *    marked approved:false until a Trine DG specialist reviews it; Jibz labels it as general guidance.
 *
 * Edit rules: keep entries short and factual, never paste text from the IATA DGR or other licensed manuals,
 * update `updated` when you change an entry.
 */
import type { Region } from "../config.js";

export type KbCategory = "company" | "services" | "capabilities" | "contact" | "process" | "industries" | "faq" | "dg_guidance" | "policy";

export interface KbEntry {
  id: string;
  title: string;
  category: KbCategory;
  region: Region | "all";
  source: "website:ng" | "website:uk" | "trine-draft";
  approved: boolean;
  updated: string;
  tags: string[];
  body: string;
}

export const KB: KbEntry[] = [
  // ───────────── Company (Nigeria) ─────────────
  {
    id: "ng-company-profile", title: "Trine Logistics Nigeria Limited — company profile", category: "company", region: "ng",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["about", "profile", "experience", "lagos", "history"],
    body: `Trine Logistics Nigeria Limited is a Lagos-based specialist in the handling, packaging, labelling, documentation and transport of dangerous goods (DG), with over 10 years of dangerous goods logistics experience in West Africa. It moves hazardous materials by air, sea and land, "from Lagos to the world", and states expertise in all 9 classes of dangerous goods. Its certified team holds current IATA DGR certifications and works to IATA and local regulatory standards. Published figures: 10+ years' experience, 5,000+ DG shipments, 30+ countries reached, 200+ clients (oil & gas, pharma, chemical, manufacturing), 99% on-time rate, 0 safety incidents, 24/7 operations support. Headquarters: SAHCO Complex, Murtala Mohammed Airport, Ikeja, Lagos.`,
  },
  {
    id: "ng-why-trine", title: "Why choose Trine (Nigeria)", category: "company", region: "ng",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["why", "strengths", "safety", "speed", "cost", "tracking"],
    body: `Certified DG specialists holding current IATA DGR certifications who keep up with every edition change. Zero-incident safety record with stringent handling protocols and DG-certified staff. Fast turnaround: same-day packaging and documentation preparation, priority lanes for time-critical DG consignments. Cost-efficient: competitive rates, no hidden surcharges, consolidated shipment options. End-to-end visibility with real-time shipment tracking. 24/7 support.`,
  },
  // ───────────── Company (UK) ─────────────
  {
    id: "uk-company-profile", title: "Trine Logistics UK — company profile", category: "company", region: "uk",
    source: "website:uk", approved: true, updated: "2026-05-16", tags: ["about", "profile", "uk", "west sussex"],
    body: `Trine Logistics UK delivers end-to-end dangerous goods packaging and compliant freight solutions by air and road, fully compliant with UK and international regulations (IATA DGR compliant, ADR road certified). Published figures: 5+ years, 2,000+ DG shipments, 50+ countries, 150+ clients (pharma, aerospace, defence, oil & gas, tech), 99% on-time rate, 0 safety incidents, 24/7 support. Same-day documentation: prepared and signed off the same working day. Office: West Sussex, RH15 8RZ, United Kingdom.`,
  },
  {
    id: "uk-ng-corridor", title: "UK–Nigeria trade corridor", category: "company", region: "all",
    source: "website:uk", approved: true, updated: "2026-05-16", tags: ["uk", "nigeria", "corridor", "import", "export", "dual presence"],
    body: `Trine has a dual presence in the United Kingdom and Nigeria, enabling DG shipments between both markets with local expertise at both ends (UK office in West Sussex; Nigeria HQ at SAHCO Complex, Murtala Mohammed Airport, Lagos).`,
  },
  // ───────────── Services ─────────────
  {
    id: "svc-dg-packaging", title: "DG packaging (UN-certified packaging supply)", category: "services", region: "all",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["packaging", "un certified", "un-certified", "drums", "boxes", "supply"],
    body: `UN-certified packaging solutions for hazardous materials — liquids, solids, gases and mixed cargo. Trine sources and supplies UN-certified packaging for all classes of dangerous goods, and packs goods as part of its end-to-end service ("UN-certified packaging, proper marking, and customs clearance handled").`,
  },
  {
    id: "svc-dg-labelling", title: "DG labelling & marking", category: "services", region: "all",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["labelling", "labels", "marking", "hazard labels", "un number marking", "handling labels"],
    body: `Accurate UN number marking, hazard labels, handling labels, Shipper's Declarations and all required documentation for domestic and international dangerous goods shipments.`,
  },
  {
    id: "svc-dg-documentation", title: "DG documentation & Shipper's Declaration", category: "services", region: "all",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["documentation", "shipper's declaration", "dgd", "classification", "paperwork", "airline coordination"],
    body: `Compliant dangerous goods air freight through Nigerian airports: packaging, classification, Shipper's Declaration for Dangerous Goods, documentation, customs clearance and airline coordination for IATA DGR shipments. In the UK, documentation is prepared and signed off the same working day.`,
  },
  {
    id: "svc-air-freight", title: "Air freight (IATA DGR)", category: "services", region: "all",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["air", "air freight", "iata", "airline", "lagos", "los", "international"],
    body: `IATA-compliant air transport for restricted and permitted dangerous goods. Nigeria: direct routing from Lagos (LOS) to 150+ global destinations. UK: international DG air freight under IATA DGR.`,
  },
  {
    id: "svc-sea-freight", title: "Sea freight (IMDG)", category: "services", region: "ng",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["sea", "ocean", "imdg", "container", "vessel"],
    body: `Sea freight of dangerous goods under the IMDG Code is listed as a service on the Nigeria site (quote form and footer). Industrial chemicals, oxidisers, corrosives and flammable substances are shipped by road and sea. Details such as FCL/LCL options are confirmed by the team per enquiry.`,
  },
  {
    id: "svc-road", title: "Land transport & last-mile (ADR)", category: "services", region: "all",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["road", "land", "adr", "trucking", "last mile", "delivery", "intercity", "drivers"],
    body: `Nigeria: ADR-compliant road transport of dangerous goods across Lagos and intercity Nigeria, with dedicated DG-certified drivers, plus last-mile delivery. UK: ADR road transport.`,
  },
  {
    id: "svc-consulting", title: "DG compliance consulting", category: "services", region: "ng",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["consulting", "consultancy", "compliance", "training", "programme", "hse", "warehouse"],
    body: `Dangerous goods compliance programme set-up for your logistics, warehouse and HSE teams.`,
  },
  {
    id: "svc-full-dg", title: "Full DG solution (end-to-end)", category: "services", region: "all",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["end to end", "door to door", "complete", "full solution", "customs clearance"],
    body: `From classification to final delivery, Trine handles every stage of the hazardous cargo journey: classification and route planning, preparation of documents, UN-certified packaging, marking and labelling, customs clearance, and transport by air, sea or land with tracked delivery to the destination.`,
  },
  // ───────────── Capability status (what Jibz may and may not offer) ─────────────
  {
    id: "capabilities-status", title: "Service capability status — what Jibz may recommend", category: "capabilities", region: "all",
    source: "trine-draft", approved: false, updated: "2026-12-22", tags: ["capabilities", "warehousing", "project cargo", "general cargo", "lcl", "fcl", "temperature", "cold chain", "heavy equipment"],
    body: `CONFIRMED on the website (may be recommended): DG classification assistance, UN-certified packaging supply, DG marking & labelling, DG documentation and Shipper's Declaration, IATA DG air freight, ADR road transport and last-mile (Nigeria), customs clearance as part of DG shipments (Nigeria), sea freight under IMDG (Nigeria), DG compliance consulting (Nigeria), full end-to-end DG solution. NOT CONFIRMED on the website (do NOT promise; collect details and refer to the team): non-dangerous general cargo, warehousing/storage, project cargo, heavy equipment, LCL/FCL specifics, temperature-controlled / cold-chain pharma, radioactive material, sea freight from the UK office, customs brokerage as a stand-alone service.`,
  },
  // ───────────── Process ─────────────
  {
    id: "process-4-steps", title: "How it works — 4-step process", category: "process", region: "all",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["process", "steps", "how it works", "quote"],
    body: `1) Request a quote — submit DG details via the form, Jibz, or by calling the team. 2) Classification & planning — Trine classifies the goods, prepares documents and plans the optimal route. 3) Pack, label & clear — UN-certified packaging, proper marking and customs clearance. 4) Transport & deliver — air, sea or land, tracked delivery to the destination worldwide. Quote requests receive a response within 2 business hours (tailored quote).`,
  },
  // ───────────── Industries ─────────────
  {
    id: "industries", title: "Industries served", category: "industries", region: "all",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["industries", "oil and gas", "pharma", "aviation", "laboratories", "electronics", "lithium", "chemicals", "agriculture", "mining", "construction", "defence"],
    body: `Oil & gas (chemicals, drilling fluids, flammable liquids, petroleum products to rigs and facilities). Aviation & aerospace (aircraft engines, spares, hydraulic fluids, aerosols to MRO facilities and airlines). Pharmaceuticals & healthcare (Class 6.2 infectious substances, diagnostic specimens, controlled pharmaceutical chemicals). Laboratories & research (reagents, solvents, acids, biological materials). Technology & electronics (lithium batteries, power banks, electronic assemblies — Class 9). Manufacturing & chemicals (industrial chemicals, oxidisers, corrosives, flammables, paints, adhesives). Agriculture (pesticides, fertilisers, agrochemicals — shipped domestically across Nigeria). Construction & mining (flammable gases, corrosives). UK also serves defence.`,
  },
  // ───────────── Contact ─────────────
  {
    id: "contact-ng", title: "Contact — Nigeria", category: "contact", region: "ng",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["contact", "phone", "phone number", "telephone", "call", "email", "address", "office", "whatsapp", "hours", "reach"],
    body: `Office: SAHCO Complex, Murtala Mohammed Airport, Ikeja, Lagos State, Nigeria. Phone/WhatsApp: +234 803 355 9740. Email: info@trinelogistics.com. Working hours: Mon–Fri 8:00 AM – 6:00 PM. Response to quote requests within 2 hours on business days.`,
  },
  {
    id: "contact-uk", title: "Contact — United Kingdom", category: "contact", region: "uk",
    source: "website:uk", approved: true, updated: "2026-05-16", tags: ["contact", "phone", "phone number", "telephone", "call", "email", "address", "office", "whatsapp", "hours", "hotline", "reach"],
    body: `Office: West Sussex, RH15 8RZ, United Kingdom. Phone/WhatsApp: +44 7919 894 569. WhatsApp also on +44 7846 610417. Email: info@trinelogistics.com. Working hours: Mon–Fri 8:00 AM – 6:00 PM GMT, with a 24/7 emergency DG hotline. Response within 2 hours on business days (GMT).`,
  },
  // ───────────── FAQ ─────────────
  {
    id: "faq-what-is-dg", title: "What counts as dangerous goods?", category: "faq", region: "all",
    source: "website:ng", approved: true, updated: "2026-05-16", tags: ["what is", "dangerous goods", "hazmat", "everyday items", "perfume", "nail polish"],
    body: `Dangerous goods are items that can pose a risk to health, safety, property or the environment. Many everyday items are dangerous goods and cannot be transported without proper packaging and documentation — for example cleaning liquids, lithium batteries, medical oxygen, and cosmetics such as perfumes and nail polish.`,
  },
  {
    id: "faq-pricing", title: "How are prices / quotes given?", category: "faq", region: "all",
    source: "trine-draft", approved: false, updated: "2026-12-22", tags: ["price", "cost", "rate", "quote", "how much", "charges", "duties"],
    body: `Jibz does not give prices. Freight rates, airline and shipping-line charges, DG handling, packaging and customs duties depend on the goods, packaging, route, carrier and date. Jibz collects the shipment details and the Trine sales team prepares a formal quotation (usually within 2 business hours). Only authorised Trine staff can issue quotations.`,
  },
  {
    id: "faq-un-unknown", title: "I don't know the UN number or class", category: "faq", region: "all",
    source: "trine-draft", approved: false, updated: "2026-12-22", tags: ["un number", "unknown", "classification", "sds", "msds", "class"],
    body: `That's fine — classification is part of Trine's service. Share the product name, manufacturer, physical state (liquid/solid/gas), quantity and, ideally, the Safety Data Sheet (SDS/MSDS). The SDS "Transport information" section often states the supplier's UN number and class, but a Trine DG specialist must verify the classification before shipment.`,
  },
  // ───────────── General DG guidance (Trine-authored, pending specialist approval) ─────────────
  {
    id: "dg-classes-overview", title: "The 9 hazard classes — plain-language overview", category: "dg_guidance", region: "all",
    source: "trine-draft", approved: false, updated: "2026-12-22", tags: ["class", "classes", "hazard", "division", "explosives", "gases", "flammable", "toxic", "infectious", "radioactive", "corrosive", "miscellaneous"],
    body: `Internationally, dangerous goods are grouped into 9 classes: 1 explosives; 2 gases (flammable, non-flammable, toxic); 3 flammable liquids; 4 flammable solids and substances that react with air or water; 5 oxidisers and organic peroxides; 6 toxic and infectious substances; 7 radioactive material; 8 corrosives; 9 miscellaneous (including lithium batteries and dry ice). Some goods also have a secondary ("subsidiary") hazard. Liquids and solids in several classes are assigned a packing group (I high, II medium, III low danger). The exact classification of a product must come from its SDS and a qualified DG specialist.`,
  },
  {
    id: "dg-info-needed", title: "Information Trine needs for a DG enquiry", category: "dg_guidance", region: "all",
    source: "trine-draft", approved: false, updated: "2026-12-22", tags: ["information", "details", "requirements", "checklist", "enquiry"],
    body: `Product/chemical name and what it is used for; SDS/MSDS if available; UN number, proper shipping name, class and packing group if known; physical state; quantity, number of packages, net and gross weight, package dimensions and current packaging; origin and destination (city and country); preferred mode (air/sea/road) and required date; whether collection, customs clearance and final delivery are needed; and contact details.`,
  },
  {
    id: "dg-lithium-batteries", title: "Lithium batteries — what we need to know", category: "dg_guidance", region: "all",
    source: "trine-draft", approved: false, updated: "2026-12-22", tags: ["lithium", "battery", "batteries", "power bank", "ion", "metal", "watt-hour", "wh", "class 9"],
    body: `Lithium batteries are Class 9 dangerous goods and among the most frequently rejected air cargo, so details matter. Trine needs: chemistry (lithium-ion or lithium-metal); whether the batteries are shipped on their own, packed with equipment, or contained in equipment; watt-hour rating (Li-ion) or lithium content (Li-metal) per cell/battery; number of batteries and net weight; whether they have passed UN 38.3 testing (manufacturer test summary); state of charge; packaging; and route/mode. Damaged, defective or recalled batteries need special handling and must be flagged. Trine's DG team confirms the correct UN number, packing instruction and airline acceptance.`,
  },
  {
    id: "dg-sds", title: "Safety Data Sheets (SDS/MSDS)", category: "dg_guidance", region: "all",
    source: "trine-draft", approved: false, updated: "2026-12-22", tags: ["sds", "msds", "safety data sheet", "section 14", "transport information"],
    body: `An SDS is the manufacturer's safety document for a chemical product. Section 14 ("Transport information") usually states the supplier's view of UN number, proper shipping name, class and packing group; Sections 2, 3 and 9 describe hazards, composition and physical properties. The SDS is important evidence but not conclusive proof of transport classification — Trine's DG specialists verify it. SDS upload directly in the chat is coming soon; meanwhile customers can email it to info@trinelogistics.com quoting their enquiry reference.`,
  },
  {
    id: "dg-shippers-declaration", title: "Shipper's Declaration for Dangerous Goods", category: "dg_guidance", region: "all",
    source: "trine-draft", approved: false, updated: "2026-12-22", tags: ["shipper's declaration", "dgd", "declaration", "air waybill", "awb", "signature"],
    body: `For air shipments of dangerous goods, the shipper must complete and sign a Shipper's Declaration for Dangerous Goods describing each item (identification, quantity, packing) and confirming it is correctly classified, packed, marked and labelled. It must be prepared by appropriately trained staff. Trine prepares the declaration and related documents as part of its documentation service.`,
  },
  {
    id: "dg-pharma-infectious", title: "Pharmaceuticals, specimens and infectious substances", category: "dg_guidance", region: "all",
    source: "trine-draft", approved: false, updated: "2026-12-22", tags: ["pharma", "pharmaceutical", "medicine", "specimen", "infectious", "6.2", "biological", "diagnostic"],
    body: `Pharmaceutical shipments may or may not be dangerous goods depending on their ingredients. Infectious substances and diagnostic specimens (Class 6.2) have specific packaging (triple packaging) and documentation rules. Trine needs: product description, whether it is infectious or otherwise regulated (e.g. controlled drugs), temperature requirements, quantity, packaging, route and required delivery date. Temperature-controlled capability must be confirmed by the team.`,
  },
  {
    id: "dg-dry-ice-radioactive", title: "Dry ice and radioactive material", category: "dg_guidance", region: "all",
    source: "trine-draft", approved: false, updated: "2026-12-22", tags: ["dry ice", "carbon dioxide solid", "radioactive", "class 7", "isotope"],
    body: `Dry ice is a Class 9 dangerous good on aircraft (quantity per package and venting matter). Radioactive material (Class 7) is highly regulated and needs specialist and often licence-holder involvement. Both are always referred to a Trine DG specialist.`,
  },
  {
    id: "dg-regulations-overview", title: "Which regulations apply (air, sea, road)", category: "dg_guidance", region: "all",
    source: "trine-draft", approved: false, updated: "2026-12-22", tags: ["regulations", "iata", "icao", "imdg", "adr", "dgr", "rules", "edition"],
    body: `Air: ICAO Technical Instructions, applied by airlines through the IATA Dangerous Goods Regulations (DGR, a new edition every year effective 1 January), plus State and operator (airline) variations. Sea: the IMDG Code. Road: ADR in Europe (and as the reference for Trine's road operations), plus national rules (e.g. Nigerian and UK regulations). Jibz checks the regulatory reference register for the edition in force but cannot quote the regulations themselves.`,
  },
  // ───────────── Policy ─────────────
  {
    id: "policy-privacy", title: "How Jibz uses customer data", category: "policy", region: "all",
    source: "trine-draft", approved: false, updated: "2026-12-22", tags: ["privacy", "data", "consent", "gdpr", "ndpa"],
    body: `Details shared with Jibz are stored securely and used only to respond to the enquiry and prepare quotations. They are shared with Trine staff and the email provider used to notify the team, and not sold or used for marketing without permission. Customers can ask info@trinelogistics.com to access or delete their data. Conversations are processed by Google's Gemini AI service to generate replies.`,
  },
];
