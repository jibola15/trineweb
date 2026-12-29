import type { ShipmentStatus } from "../shipments/status.js";

/** Statuses customers are emailed about. */
export const NOTIFICATIONS: Partial<Record<ShipmentStatus, { subject: string; message: string }>> = {
  shipment_received: { subject: "Shipment received", message: "We have received your shipment and are getting it ready to travel." },
  departed_origin: { subject: "Shipment dispatched", message: "Your shipment has left its origin and is on its way." },
  in_transit: { subject: "Shipment in transit", message: "Your shipment is in transit." },
  arrived_destination: { subject: "Shipment arrived at destination", message: "Your shipment has arrived at its destination." },
  customs_clearance: { subject: "Shipment in customs clearance", message: "Your shipment is going through customs clearance." },
  ready_for_collection: { subject: "Shipment ready for collection", message: "Your shipment is ready for collection. Please contact us to arrange it." },
  delivered: { subject: "Shipment delivered", message: "Your shipment has been delivered. Thank you for choosing Trine Logistics." },
  delayed: { subject: "Shipment delayed", message: "Your shipment is delayed. We are following it up and will keep you informed." },
};

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function shipmentEmail(i: { status: ShipmentStatus; trackingNumber: string; customerName: string; origin: string; destination: string; url: string }) {
  const n = NOTIFICATIONS[i.status]!;
  const subject = `${n.subject} — ${i.trackingNumber}`;
  const text = `Dear ${i.customerName},\n\n${n.message}\n\nTracking number: ${i.trackingNumber}\nRoute: ${i.origin} to ${i.destination}\n\nTrack your shipment: ${i.url}\n\nTrine Logistics\ninfo@trinelogistics.com`;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f7f7f7;font-family:Arial,sans-serif;color:#333">
<div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e0e6eb;border-radius:12px;padding:32px">
<h2 style="margin:0 0 16px;color:#080808">${esc(n.subject)}</h2>
<p>Dear ${esc(i.customerName)},</p><p>${esc(n.message)}</p>
<p style="background:#f7f7f7;border-radius:8px;padding:14px"><b>${esc(i.trackingNumber)}</b><br>${esc(i.origin)} → ${esc(i.destination)}</p>
<p><a href="${esc(i.url)}" style="display:inline-block;background:#146ef5;color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px">Track shipment</a></p>
<p style="color:#777;font-size:13px;margin-bottom:0">Trine Logistics · info@trinelogistics.com</p>
</div></body></html>`;
  return { subject, text, html };
}
