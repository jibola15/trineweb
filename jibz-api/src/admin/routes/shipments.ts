import { z } from "zod";
import { CreateShipment, ManualEvent, Segment, ShipmentFilters, UpdateShipment } from "../../shipments/input.js";
import {
  addManualEvent, addSegment, createShipment, deleteEvent, deleteSegment, deleteShipment, getShipment, listShipments, setEventVisibility, shipmentDetail, updateShipment,
} from "../../shipments/service.js";
import { syncShipment } from "../../tracking/sync.js";
import { body, validate, type Route } from "../route.js";

const Delete = z.object({ confirm: z.string().max(40), reason: z.string().trim().min(3, "Please give a reason").max(500) });

export const shipmentRoutes: Route[] = [
  {
    method: "GET", path: "/shipments", role: "viewer",
    handle: ({ query }) => listShipments(validate(ShipmentFilters, Object.fromEntries([...query].filter(([, v]) => v !== "")))),
  },
  { method: "POST", path: "/shipments", role: "staff", handle: async ({ req, user }) => createShipment(await body(req, CreateShipment), user) },
  { method: "GET", path: "/shipments/:id", role: "viewer", handle: ({ params }) => shipmentDetail(params[0]!) },
  { method: "PUT", path: "/shipments/:id", role: "staff", handle: async ({ req, user, params }) => updateShipment(params[0]!, await body(req, UpdateShipment), user) },
  {
    method: "DELETE", path: "/shipments/:id", role: "admin",
    handle: async ({ req, user, params }) => { await deleteShipment(params[0]!, await body(req, Delete), user); return { ok: true }; },
  },
  { method: "POST", path: "/shipments/:id/sync", role: "staff", handle: async ({ params }) => { await getShipment(params[0]!); return syncShipment(params[0]!, "manual"); } },
  { method: "POST", path: "/shipments/:id/events", role: "staff", handle: async ({ req, user, params }) => addManualEvent(params[0]!, await body(req, ManualEvent), user) },
  {
    method: "PATCH", path: "/shipments/:id/events/:id", role: "staff",
    handle: async ({ req, user, params }) => ({ currentStatus: await setEventVisibility(params[0]!, params[1]!, (await body(req, z.object({ customerVisible: z.boolean() }))).customerVisible, user) }),
  },
  { method: "DELETE", path: "/shipments/:id/events/:id", role: "staff", handle: async ({ user, params }) => ({ currentStatus: await deleteEvent(params[0]!, params[1]!, user) }) },
  { method: "POST", path: "/shipments/:id/segments", role: "staff", handle: async ({ req, user, params }) => addSegment(params[0]!, await body(req, Segment), user) },
  { method: "DELETE", path: "/shipments/:id/segments/:id", role: "staff", handle: async ({ user, params }) => { await deleteSegment(params[0]!, params[1]!, user); return { ok: true }; } },
];
