import { api } from "./api.js";
import { OFFSETS, SOURCES, STATUS, TYPES } from "./constants.js";
import { $, busy, css, date, dateTime, dialog, field, html, mount, pill, statusPill, testPill, toast } from "./ui.js";

const fact = (label, value) => html`<div><dt class="text-xs font-bold uppercase tracking-wide text-gray-400">${label}</dt><dd class="text-[15px] text-title mt-0.5 break-words">${value || "—"}</dd></div>`;
const card = (title, body, action) => html`<section class="${css.card} p-6"><div class="flex items-center justify-between gap-3 mb-4"><h2 class="font-title font-bold text-lg text-title">${title}</h2>${action}</div>${body}</section>`;
const SYNC_TONE = { success: "green", no_data: "gray", subscribed: "blue", skipped: "amber", failed: "red" };

export async function shipmentPage(el, { id, can, reload }) {
  const d = await api("GET", `/shipments/${id}`);
  const s = d.shipment;
  const edit = can("staff");
  const base = `/shipments/${id}`;

  mount(el, html`<a href="#/shipments" class="${css.link} text-sm">← All shipments</a>
    <div class="flex flex-wrap items-center gap-3 mt-3 mb-6"><h1 class="font-title font-extrabold text-2xl text-title">${s.trackingNumber}</h1>${statusPill(s.currentStatus)}${s.isTest && testPill()}
      ${edit && html`<div class="sm:ml-auto flex flex-wrap gap-2"><button data-do="milestone" class="${css.primary}">Update status</button><button data-do="sync" class="${css.secondary}">Sync airline tracking</button>
      <a href="#${base}/edit" class="${css.secondary}">Edit</a>${can("admin") && html`<button data-do="delete" class="${css.secondary} text-red-600">Delete</button>`}</div>`}</div>
    <div class="grid lg:grid-cols-3 gap-6 items-start"><div class="lg:col-span-2 space-y-6">
      ${card("Tracking history", events(d.events, edit))}
      ${card("Flight legs", segments(d.segments, edit), edit && html`<button data-do="segment" class="${css.link} text-sm">Add leg</button>`)}
      ${card("Airline synchronisation", syncLogs(d.syncLogs, s))}
      ${card("Change history", d.history.length ? html`<ul class="space-y-2 text-sm">${d.history.map((h) => html`<li><b class="text-title">${h.action.replace(/[._]/g, " ")}</b> by ${h.actor} <span class="text-gray-400">· ${dateTime(h.createdAt)}</span>${changed(h)}</li>`)}</ul>` : html`<p class="text-sm text-gray-500">No changes recorded.</p>`)}
    </div><div class="space-y-6">
      ${card("Shipment", html`<dl class="space-y-4">${fact("Route", `${s.origin}, ${s.originCountry} → ${s.destination}, ${s.destinationCountry}`)}${fact("Type", TYPES[s.shipmentType])}${fact("Airline", d.airline?.airlineName)}
        ${fact("Master AWB", s.airlineAwb)}${s.houseAwb && fact("House AWB", s.houseAwb)}${fact("Booked", date(s.bookingDate))}${fact("Estimated arrival", date(s.estimatedArrival))}
        ${s.airlineEta && fact("Airline estimate (shown to customer)", date(s.airlineEta))}${fact("Description", s.description)}</dl>`)}
      ${card("Customer", html`<dl class="space-y-4">${fact("Name", s.customerName)}${fact("Company", s.customerCompany)}${fact("Email", s.customerEmail)}${fact("Phone", s.customerPhone)}${fact("Reference", s.customerReference)}
        ${fact("Status emails", s.isTest ? "Off for test shipments" : s.notifyCustomer ? (s.customerEmail ? "On" : "On, but no email address") : "Off")}</dl>
        ${d.emails.length > 0 && html`<ul class="mt-4 pt-4 border-t border-stroke text-sm space-y-1">${d.emails.map((m) => html`<li>${STATUS[m.key] ?? m.key}: ${m.status} <span class="text-gray-400">${dateTime(m.sentAt ?? m.createdAt)}</span></li>`)}</ul>`}`)}
      ${card("Internal notes", html`<p class="text-sm whitespace-pre-wrap">${s.internalNotes || "None"}</p><p class="text-xs text-gray-400 mt-3">Never shown to customers.</p>`)}
    </div></div>`);

  const actions = {
    milestone: () => milestoneDialog(base, reload),
    segment: () => segmentDialog(base, reload),
    delete: () => deleteDialog(base, s),
    sync: (b) => busy(b, async () => {
      b.textContent = "Synchronising…";
      const r = await api("POST", `${base}/sync`, {}).finally(() => { b.textContent = "Sync airline tracking"; });
      toast(r.message, r.status === "failed" ? "error" : r.status === "skipped" ? "warn" : "ok");
      reload();
    }),
    toggle: (b) => busy(b, async () => { await api("PATCH", `${base}/events/${b.dataset.id}`, { customerVisible: b.dataset.visible !== "true" }); reload(); }),
    "delete-event": (b) => { if (confirm("Delete this manual milestone? The deletion is recorded in the change history.")) busy(b, async () => { await api("DELETE", `${base}/events/${b.dataset.id}`); reload(); }); },
    "delete-segment": (b) => { if (confirm("Remove this flight leg?")) busy(b, async () => { await api("DELETE", `${base}/segments/${b.dataset.id}`); reload(); }); },
  };
  el.addEventListener("click", (e) => { const b = e.target.closest("[data-do]"); if (b) actions[b.dataset.do](b); });
}

const changed = (h) => h.action === "shipment.updated" && h.details && html`<div class="text-gray-500">${Object.entries(h.details).map(([k, [a, b]]) => html`<div>${k}: ${a ?? "empty"} → ${b ?? "empty"}</div>`)}</div>`;

const events = (list, edit) => list.length === 0 ? html`<p class="text-sm text-gray-500">No events yet.</p>` : html`<ol class="space-y-4">${list.map((e) => html`<li class="flex gap-3 ${e.customerVisible ? "" : "opacity-70"}">
  <span class="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${e.source === "manual" ? "bg-gray-400" : "bg-primary"}"></span>
  <div class="flex-1 min-w-0"><div class="flex flex-wrap items-center gap-2"><b class="text-title text-[15px]">${e.eventDescription}</b>${e.status && e.eventDescription !== STATUS[e.status] && pill(STATUS[e.status], "blue")}${pill(SOURCES[e.source], e.source === "mock" ? "amber" : "gray")}${!e.customerVisible && pill("Internal only", "amber")}</div>
    <p class="text-sm text-gray-500">${date(e.eventDate)}${e.eventTime && ` ${e.eventTime.slice(0, 5)}`}${e.utcOffset && ` (UTC${e.utcOffset})`}${e.location && ` · ${e.location}`}</p>${e.remarks && html`<p class="text-sm mt-1">${e.remarks}</p>`}
    ${edit && html`<div class="flex gap-4 mt-1 text-sm"><button data-do="toggle" data-id="${e.id}" data-visible="${e.customerVisible}" class="${css.link}">${e.customerVisible ? "Hide from customer" : "Show to customer"}</button>${e.source === "manual" && html`<button data-do="delete-event" data-id="${e.id}" class="text-red-600 font-semibold hover:underline">Delete</button>`}</div>`}</div></li>`)}</ol>`;

const segments = (list, edit) => list.length === 0 ? html`<p class="text-sm text-gray-500">No flight legs recorded. Add one for each connecting flight or airline.</p>` : html`<div class="overflow-x-auto"><table class="w-full"><thead><tr>${["Flight", "Route", "Departure", "Arrival", "AWB", "Status", ""].map((h) => html`<th class="${css.th} !px-2">${h}</th>`)}</tr></thead>
  <tbody class="divide-y divide-stroke">${list.map((g) => html`<tr>${[g.flightNumber ?? "—", `${g.origin} → ${g.destination}`, `${dateTime(g.departureDate)}${g.departureDate && !g.departureActual ? " (planned)" : ""}`, `${dateTime(g.arrivalDate)}${g.arrivalDate && !g.arrivalActual ? " (planned)" : ""}`, g.airlineAwb ?? "—", g.segmentStatus].map((v) => html`<td class="${css.td} !px-2">${v}</td>`)}
  <td class="${css.td} !px-2">${edit && g.source === "manual" && html`<button data-do="delete-segment" data-id="${g.id}" class="text-red-600 font-semibold hover:underline">Remove</button>`}</td></tr>`)}</tbody></table></div>`;

const syncLogs = (logs, s) => html`<p class="text-sm mb-3">Last successful synchronisation: <b class="text-title">${s.lastSyncedAt ? dateTime(s.lastSyncedAt) : "never"}</b></p>
  ${logs.length > 0 && html`<ul class="space-y-2 text-sm">${logs.map((l) => html`<li class="flex flex-wrap items-center gap-2">${pill(l.syncStatus.replace("_", " "), SYNC_TONE[l.syncStatus])}<span>${SOURCES[l.provider] ?? l.provider} · ${l.trigger}${l.eventsAdded > 0 && ` · ${l.eventsAdded} new`}</span><span class="text-gray-400">${dateTime(l.syncedAt)}</span>${l.errorMessage && html`<span class="w-full text-gray-500">${l.errorMessage}</span>`}</li>`)}</ul>`}`;

function milestoneDialog(base, reload) {
  const now = new Date(Date.now() + 3_600_000).toISOString(); // Nigerian time
  dialog({
    title: "Update status", submit: "Save milestone",
    body: [
      field({ name: "status", label: "Tracking status", type: "select", options: Object.entries(STATUS), wide: true }),
      field({ name: "date", label: "Date", type: "date", value: now.slice(0, 10), required: true }),
      field({ name: "time", label: "Time", type: "time", value: now.slice(11, 16), required: true }),
      field({ name: "utcOffset", label: "Time zone", type: "select", options: OFFSETS }),
      field({ name: "location", label: "Location", placeholder: "Lagos (LOS)" }),
      field({ name: "remarks", label: "Remarks", type: "textarea", wide: true, hint: "Customers can read this unless the milestone is internal." }),
      field({ name: "customerVisible", label: "Visible to the customer", type: "checkbox", value: true, wide: true, hint: "Untick to keep it internal. Internal milestones do not change the public status." }),
    ],
    onSubmit: async (v) => { await api("POST", `${base}/events`, v); toast("Milestone saved"); reload(); },
  });
}

async function segmentDialog(base, reload) {
  const { airlines } = await api("GET", "/airlines");
  dialog({
    title: "Add flight leg", submit: "Add leg",
    body: [
      field({ name: "origin", label: "From", required: true, placeholder: "LOS" }), field({ name: "destination", label: "To", required: true, placeholder: "IST" }),
      field({ name: "airlineId", label: "Airline", type: "select", options: [["", "Same as shipment"], ...airlines.filter((a) => a.isActive).map((a) => [a.id, a.airlineName])] }),
      field({ name: "airlineAwb", label: "AWB for this leg", hint: "Only if it differs from the shipment's AWB. Choose the airline too." }),
      field({ name: "flightNumber", label: "Flight number", placeholder: "TK626" }),
      field({ name: "segmentStatus", label: "Status", type: "select", options: [["planned", "Planned"], ["departed", "Departed"], ["arrived", "Arrived"], ["cancelled", "Cancelled"]] }),
      field({ name: "departureDate", label: "Departure (your local time)", type: "datetime-local" }), field({ name: "arrivalDate", label: "Arrival (your local time)", type: "datetime-local" }),
    ],
    onSubmit: async (v) => {
      const iso = (x) => (x ? new Date(x).toISOString() : "");
      const { warnings } = await api("POST", `${base}/segments`, { ...v, departureDate: iso(v.departureDate), arrivalDate: iso(v.arrivalDate) });
      toast(warnings[0] ?? "Flight leg added", warnings.length ? "warn" : "ok");
      reload();
    },
  });
}

function deleteDialog(base, s) {
  dialog({
    title: `Delete ${s.trackingNumber}?`, submit: "Delete shipment", tone: "danger",
    body: [
      html`<p class="sm:col-span-2 text-sm">Customers will no longer be able to track this shipment. The record and its change history are kept in the database.</p>`,
      field({ name: "confirm", label: `Type ${s.trackingNumber} to confirm`, required: true, wide: true, autocomplete: "off" }),
      field({ name: "reason", label: "Reason", required: true, wide: true }),
    ],
    onSubmit: async (v) => { await api("DELETE", base, v); toast("Shipment deleted"); location.hash = "/shipments"; },
  });
}
