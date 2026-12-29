/**
 * DHL Express numbers its shipments with ten-digit waybills instead of airline AWBs. They cannot be looked up with the
 * air cargo providers, so customers get a link to DHL's own tracking page. DHL Aviation is an airline and is not included.
 */
const isDhlExpress = (airlineName: string | null | undefined) => /^DHL( Express.*)?$/i.test(airlineName?.trim() ?? "");
const WAYBILL = /^\d{10}$/;

export const courierHint = (airlineName: string) => (isDhlExpress(airlineName) ? "10-digit DHL waybill, e.g. 1234567890" : null);

/** Undefined when the airline is not a courier, so the normal AWB rules apply. */
export function checkCourierWaybill(airlineName: string, raw: string): { waybill: string } | { error: string } | undefined {
  if (!isDhlExpress(airlineName)) return undefined;
  const waybill = raw.replace(/[\s-]/g, "");
  return WAYBILL.test(waybill) ? { waybill } : { error: `${airlineName} waybills have 10 digits, for example 1234567890` };
}

export function courierTracking(airlineName: string | null | undefined, waybill: string | null): { name: string; url: string } | null {
  if (!isDhlExpress(airlineName) || !waybill || !WAYBILL.test(waybill)) return null;
  return { name: "DHL", url: `https://www.dhl.com/ca-en/home/tracking.html?tracking-id=${waybill}&submit=1` };
}
