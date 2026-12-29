import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { hashPassword, verifyPassword } from "../src/admin/password.js";
import { awbError, checkDigitOk, normalizeAwb } from "../src/shipments/awb.js";
import { currentPeriod, normalizeTrackingNumber, TRACKING_NUMBER } from "../src/shipments/numbers.js";
import { mapStatus } from "../src/tracking/status-map.js";
import { parseLocal } from "../src/tracking/time.js";
import { parseCargoAiWebhook, verifyCargoAiSignature } from "../src/tracking/providers/cargoai.js";
import { parse17TrackWebhook, verify17TrackSignature } from "../src/tracking/providers/seventeen-track.js";

describe("numbers and AWBs", () => {
  it("normalises what customers type", () => {
    expect(normalizeTrackingNumber(" trn 202612 00001 ")).toBe("TRN-202612-00001");
    expect(TRACKING_NUMBER.test("TRN-202612-00001")).toBe(true);
    expect(TRACKING_NUMBER.test("TRN-2026-00001")).toBe(true); // earlier format
    expect(TRACKING_NUMBER.test("TRN-202613-00001")).toBe(false);
    expect(TRACKING_NUMBER.test("TRN-NG-26-000001")).toBe(false);
    expect(normalizeAwb("235 1234 5675")).toBe("235-12345675");
  });
  it("takes the month from Nigerian time", () => {
    expect(currentPeriod(Date.parse("2026-12-31T22:59:00Z"))).toBe(202612);
    expect(currentPeriod(Date.parse("2026-12-31T23:00:00Z"))).toBe(202701);
  });
  it("applies each airline's AWB rules", () => {
    const rules = { awbPrefixes: ["057", "074"], awbFormat: "###-########" };
    expect(awbError("074-12345675", "AFKL", rules)).toBeUndefined();
    expect(awbError("235-12345675", "AFKL", rules)).toMatch(/start with 057 or 074/);
    expect(awbError("074-123", "AFKL", rules)).toMatch(/format/);
    expect(checkDigitOk("235-12345675")).toBe(true);
    expect(checkDigitOk("235-12345678")).toBe(false);
  });
});

describe("status mapping", () => {
  const route = { origin: "LOS", destination: "LHR" };
  const map = (code: string, station?: string) => mapStatus({ code, station, at: "" }, route);
  it("uses the station to tell origin, hub and destination apart", () => {
    expect(map("DEP", "LOS")).toBe("departed_origin");
    expect(map("DEP", "IST")).toBe("in_transit");
    expect(map("RCF", "IST")).toBe("arrived_transit_hub");
    expect(map("RCF", "LHR")).toBe("arrived_destination");
    expect(map("DLV", "LHR")).toBe("delivered");
  });
  it("does not call a hand-over at a hub a delivery", () => { expect(map("DLV", "IST")).toBe("arrived_transit_hub"); });
  it("does not guess when the route is unknown, or for unknown codes", () => {
    expect(mapStatus({ code: "ARR", station: "IST", at: "" }, {})).toBe("in_transit");
    expect(map("ZZZ", "LOS")).toBeNull();
  });
});

describe("timestamps", () => {
  it("keeps local time and orders by absolute time", () => {
    expect(parseLocal("2025-08-14T19:25:00+08:00")).toMatchObject({ date: "2025-08-14", time: "19:25", offset: "+08:00", at: new Date("2025-08-14T11:25:00Z") });
    expect(parseLocal("2025-08-14")).toMatchObject({ time: null, offset: null });
    expect(parseLocal("not a date")).toBeUndefined();
  });
});

describe("webhooks", () => {
  it("accepts 17TRACK's documented test vector and rejects tampering", () => {
    const body = '{"event":"AWB_STOPPED","data":{"number":"180-33560461","icao":"KAL","tag":""}}';
    const sign = "7100ccc11f0a91a1aaf527e74edb8b1a332dc14c5566cfd92ec2dcff796ccf67";
    expect(verify17TrackSignature(body, sign, "123456ABCDEF")).toBe(true);
    expect(verify17TrackSignature(`${body} `, sign, "123456ABCDEF")).toBe(false);
    expect(verify17TrackSignature(body, sign, "")).toBe(false);
    expect(parse17TrackWebhook(JSON.parse(body))).toBeNull();
  });
  it("checks CargoAi's HMAC", () => {
    const good = createHmac("sha256", "k").update("{}").digest("base64");
    expect(verifyCargoAiSignature("{}", good, "k")).toBe(true);
    expect(verifyCargoAiSignature("{}", good, "other")).toBe(false);
    expect(verifyCargoAiSignature("{}", null, "k")).toBe(false);
  });
  it("never turns planned events into confirmed ones", () => {
    const cargo = parseCargoAiWebhook({ awb: "000-01234567", origin: "TPE", destination: "DUS", events: [
      { code: "DEP", eventDate: "2025-08-14T19:25:00+08:00", eventLocation: "TPE", pieces: "20", isPlanned: false, flight: { number: "CV9363", origin: "TPE", destination: "LUX", actualDeparture: "2025-08-14T19:25:00+08:00", scheduledArrival: "2025-08-15T06:00:00+02:00" } },
      { code: "ARR", eventDate: "2025-08-15T06:00:00+02:00", eventLocation: "LUX", isPlanned: true },
    ] })!;
    expect(cargo.events.map((e) => e.code)).toEqual(["DEP"]);
    expect(cargo.legs).toEqual([expect.objectContaining({ flight: "CV9363", departureActual: true, arrivalActual: false })]);
    const track = parse17TrackWebhook({ event: "AWB_UPDATED", data: { number: "172-56846414", track_info: { shipment: {
      awb_info: { origin_iata: "CAN", destination_iata: "OSL" },
      awb_tracking_infos: [{ status_code: "DEP", station: "CAN", date: "2025-08-14T19:25:00+08:00", planned: false, pieces: 3 }, { status_code: "ARR", station: "IST", date: "2025-08-15T05:00:00+03:00", planned: true }],
      awb_transport_infos: [{ flight_no: "TK1", origin_iata: "CAN", destination_iata: "IST", atd: "2025-08-14T19:25:00+08:00", eta: "2025-08-15T05:00:00+03:00" }],
    } } } })!;
    expect(track.events).toHaveLength(1);
    expect(track.legs[0]).toMatchObject({ departureActual: true, arrivalActual: false });
  });
});

it("hashes passwords", async () => {
  const h = await hashPassword("correct horse battery");
  expect(await verifyPassword("correct horse battery", h)).toBe(true);
  expect(await verifyPassword("wrong", h)).toBe(false);
});
