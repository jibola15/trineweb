/**
 * Preliminary shipment calculations. All results are estimates subject to carrier confirmation:
 * volumetric divisors and chargeable-weight rules vary by carrier, service and agreement.
 */
export interface PackageLine { length_cm: number; width_cm: number; height_cm: number; quantity: number; weight_kg_each?: number }
export type Mode = "air" | "sea" | "road";

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function calculateShipment(input: { mode: Mode; packages: PackageLine[]; total_gross_weight_kg?: number; volumetric_divisor?: number }, defaultDivisor: number) {
  const { mode, packages } = input;
  if (!packages.length) throw new Error("At least one package line is required");
  for (const p of packages) {
    if (![p.length_cm, p.width_cm, p.height_cm].every((v) => v > 0 && v <= 2000)) throw new Error("Dimensions must be between 0 and 2000 cm");
    if (!Number.isInteger(p.quantity) || p.quantity < 1 || p.quantity > 10000) throw new Error("Quantity must be a whole number from 1 to 10000");
  }
  const pieces = packages.reduce((s, p) => s + p.quantity, 0);
  const volumeCm3 = packages.reduce((s, p) => s + p.length_cm * p.width_cm * p.height_cm * p.quantity, 0);
  const cbm = volumeCm3 / 1_000_000;
  const linesHaveWeights = packages.every((p) => typeof p.weight_kg_each === "number");
  const gross = input.total_gross_weight_kg ?? (linesHaveWeights ? packages.reduce((s, p) => s + (p.weight_kg_each ?? 0) * p.quantity, 0) : undefined);

  const out: Record<string, unknown> = {
    mode,
    number_of_packages: pieces,
    dimensions: packages.map((p) => `${p.quantity} × ${p.length_cm}×${p.width_cm}×${p.height_cm} cm`),
    cargo_volume_cbm: r3(cbm),
    actual_gross_weight_kg: gross !== undefined ? r2(gross) : null,
  };
  if (mode === "air" || mode === "road") {
    const divisor = input.volumetric_divisor ?? (mode === "air" ? defaultDivisor : 3000);
    const volumetric = volumeCm3 / divisor;
    out.volumetric_divisor = divisor;
    out.volumetric_weight_kg = r2(volumetric);
    out.chargeable_weight_kg = gross !== undefined ? r2(Math.max(gross, volumetric)) : null;
    out.basis = gross === undefined ? "gross weight unknown — chargeable weight needs actual weight" : gross >= volumetric ? "actual weight" : "volumetric weight";
  } else {
    const tonnes = gross !== undefined ? gross / 1000 : undefined;
    out.weight_tonnes = tonnes !== undefined ? r3(tonnes) : null;
    out.revenue_tons_wm = tonnes !== undefined ? r3(Math.max(cbm, tonnes)) : null; // LCL W/M basis: 1 cbm vs 1 tonne
  }
  out.disclaimer = "Preliminary estimate only. Volumetric divisor, chargeable weight and container fit are subject to carrier confirmation.";
  return out;
}
