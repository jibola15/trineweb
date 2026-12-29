export const STATUS = {
  booking_confirmed: "Booking Confirmed", shipment_received: "Shipment Received", processing: "Processing", ready_for_dispatch: "Ready for Dispatch",
  departed_origin: "Departed Origin", in_transit: "In Transit", arrived_transit_hub: "Arrived at Transit Hub", arrived_destination: "Arrived at Destination",
  customs_clearance: "Customs Clearance", ready_for_collection: "Ready for Collection", delivered: "Delivered", delayed: "Delayed",
  exception: "Shipment Exception", cancelled: "Cancelled",
};
export const TYPES = { air_freight: "Air Freight", ocean_freight: "Ocean Freight", road_freight: "Road Freight", dangerous_goods: "Dangerous Goods", other: "Other" };
export const PROVIDERS = { default: "Default provider", "17track": "17TRACK Air Cargo", cargoai: "CargoAi Track & Trace", direct: "Direct airline API", manual: "Manual updates only" };
export const SOURCES = { manual: "Manual", "17track": "Airline · 17TRACK", cargoai: "Airline · CargoAi", direct: "Airline", mock: "MOCK DATA" };
export const ROLES = { admin: "Administrator", staff: "Staff", viewer: "View only" };
export const OFFSETS = [["+01:00", "UTC+1 (Nigeria)"], ["+00:00", "UTC+0 (UK winter)"], ["+02:00", "UTC+2"], ["+03:00", "UTC+3"], ["+04:00", "UTC+4"], ["+05:30", "UTC+5:30"], ["+08:00", "UTC+8"], ["-05:00", "UTC-5"], ["-08:00", "UTC-8"]];
