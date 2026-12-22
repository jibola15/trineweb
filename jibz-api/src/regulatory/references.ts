/**
 * DG Regulatory Reference register (Stage 1 seed; becomes the admin "Regulatory Reference Manager" in Stage 3).
 *
 * Rule: an edition only becomes "current" when a Trine reviewer verifies it. If a pending edition's effective date
 * has passed and nobody has verified it, Jibz reports the edition in force *and* that verification is overdue —
 * it never silently treats a superseded or unverified edition as current guidance.
 */
export type RegStatus = "current" | "superseded" | "pending_verification";
export type Regulation = "IATA_DGR" | "ICAO_TI" | "IMDG" | "ADR";

export interface RegulatoryReference {
  id: string;
  regulation: Regulation;
  sourceName: string;
  edition: string;
  publicationDate?: string;
  effectiveDate: string; // YYYY-MM-DD
  expiryDate?: string;
  officialUrl: string;
  licensingStatus: "public_reference_only" | "licensed_for_internal_use" | "licensed_for_ai_use";
  permittedUsage: string;
  status: RegStatus;
  lastVerifiedAt?: string;
  notes?: string;
}

const IATA_USAGE = "Link and cite edition only. Copyrighted — content must NOT be stored, indexed or sent to AI without written IATA authorisation.";

export const REGULATORY_REFERENCES: RegulatoryReference[] = [
  {
    id: "iata-dgr-67", regulation: "IATA_DGR", sourceName: "IATA Dangerous Goods Regulations", edition: "67th Edition (2026)",
    effectiveDate: "2026-01-01", officialUrl: "https://www.iata.org/en/publications/dgr/",
    licensingStatus: "public_reference_only", permittedUsage: IATA_USAGE, status: "current", lastVerifiedAt: "2026-12-22",
    notes: "Trine's adopted reference edition (instruction from Trine, 22 Dec 2026). To change edition, add the new edition here as current and mark this one superseded.",
  },
  {
    id: "imdg-code", regulation: "IMDG", sourceName: "IMDG Code (IMO)", edition: "Edition in force — to be recorded by Trine DG team",
    effectiveDate: "2026-01-01", officialUrl: "https://www.imo.org/en/publications/Pages/IMDG%20Code.aspx",
    licensingStatus: "public_reference_only", permittedUsage: "Link and cite only. Copyrighted IMO publication.", status: "pending_verification",
    notes: "Edition/amendment number not yet recorded in the register.",
  },
  {
    id: "adr", regulation: "ADR", sourceName: "ADR — Agreement concerning the International Carriage of Dangerous Goods by Road (UNECE)", edition: "Edition in force — to be recorded by Trine DG team",
    effectiveDate: "2025-01-01", officialUrl: "https://unece.org/transport/standards/transport/dangerous-goods/adr-agreement-concerning-international-carriage",
    licensingStatus: "public_reference_only", permittedUsage: "Link and cite only.", status: "pending_verification",
    notes: "Edition not yet recorded in the register.",
  },
  {
    id: "icao-ti", regulation: "ICAO_TI", sourceName: "ICAO Technical Instructions for the Safe Transport of Dangerous Goods by Air", edition: "Edition in force — to be recorded by Trine DG team",
    effectiveDate: "2025-01-01", officialUrl: "https://www.icao.int/safety/DangerousGoods",
    licensingStatus: "public_reference_only", permittedUsage: "Link and cite only. Copyrighted ICAO publication.", status: "pending_verification",
  },
];

export function getRegulatoryStatus(regulation: Regulation, today: string, refs = REGULATORY_REFERENCES) {
  const all = refs.filter((r) => r.regulation === regulation).sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
  const verifiedCurrent = all.filter((r) => r.status === "current").at(-1);
  const inForceByDate = all.filter((r) => r.effectiveDate <= today && (!r.expiryDate || r.expiryDate >= today)).at(-1);
  const upcoming = all.filter((r) => r.effectiveDate > today);
  const overdue = all.filter((r) => r.status === "pending_verification" && r.effectiveDate <= today);

  const warnings: string[] = [];
  if (inForceByDate && verifiedCurrent && inForceByDate.id !== verifiedCurrent.id) {
    warnings.push(`${inForceByDate.edition} has been in effect since ${inForceByDate.effectiveDate} but has not yet been verified by Trine's DG team; ${verifiedCurrent.edition} is superseded. Any requirements must be confirmed by a DG specialist against ${inForceByDate.edition}.`);
  }
  if (!verifiedCurrent) warnings.push("No verified edition is recorded for this regulation. Refer technical questions to a Trine DG specialist.");
  return {
    regulation,
    today,
    edition_in_force_by_date: inForceByDate ? pick(inForceByDate) : null,
    trine_verified_current: verifiedCurrent ? pick(verifiedCurrent) : null,
    upcoming_editions: upcoming.map(pick),
    verification_overdue: overdue.map((r) => r.edition),
    warnings,
  };
}
const pick = (r: RegulatoryReference) => ({ edition: r.edition, source: r.sourceName, effective_date: r.effectiveDate, status: r.status, official_url: r.officialUrl, usage: r.permittedUsage, notes: r.notes });
