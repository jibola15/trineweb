import { api } from "./api.js";
import { STATUS } from "./constants.js";
import { $, css, date, dateTime, errorBox, field, formData, html, mount, pill, spinner, statusPill, testPill } from "./ui.js";

// Kept while moving between pages, so "back" returns to the same list.
let filters = {};
let page = 1;

export async function shipmentsPage(el, { can }) {
  const { airlines } = await api("GET", "/airlines");
  const any = [["", "Any"]];
  mount(el, html`<div class="flex flex-wrap items-center justify-between gap-4 mb-6">
      <h1 class="font-title font-extrabold text-2xl text-title">Shipments</h1>
      ${can("staff") && html`<a href="#/shipments/new" class="${css.primary}">Create shipment</a>`}</div>
    <form class="${css.card} p-5 mb-6"><div class="flex gap-3 items-end">
        <div class="flex-1">${field({ name: "q", label: "Search", value: filters.q, placeholder: "Tracking number, customer, AWB or reference" })}</div>
        <button class="${css.primary}">Search</button></div>
      <details class="mt-4" ${Object.keys(filters).some((k) => k !== "q" && filters[k]) ? html`open` : ""}><summary class="cursor-pointer text-sm font-semibold text-primary w-fit">Filters</summary>
        <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
          ${field({ name: "trackingNumber", label: "Tracking number", value: filters.trackingNumber })}
          ${field({ name: "customer", label: "Customer", value: filters.customer })}
          ${field({ name: "airlineId", label: "Airline", type: "select", value: filters.airlineId, options: [...any, ...airlines.map((a) => [a.id, a.airlineName])] })}
          ${field({ name: "status", label: "Status", type: "select", value: filters.status, options: [...any, ...Object.entries(STATUS)] })}
          ${field({ name: "origin", label: "Origin", value: filters.origin })}
          ${field({ name: "destination", label: "Destination", value: filters.destination })}
          ${field({ name: "bookedFrom", label: "Booked from", type: "date", value: filters.bookedFrom })}
          ${field({ name: "bookedTo", label: "Booked to", type: "date", value: filters.bookedTo })}
        </div><button type="button" data-clear class="${css.link} text-sm mt-4">Clear filters</button></details></form>
    <div data-results></div>`);

  const results = $("[data-results]", el);
  async function load() {
    mount(results, spinner());
    try {
      const data = await api("GET", `/shipments?${new URLSearchParams({ ...filters, page })}`);
      mount(results, table(data, can));
      results.querySelectorAll("[data-page]").forEach((b) => b.addEventListener("click", () => { page = Number(b.dataset.page); load(); }));
    } catch (e) { mount(results, errorBox(e.message)); }
  }
  $("form", el).addEventListener("submit", (e) => { e.preventDefault(); filters = formData(e.target); page = 1; load(); });
  $("[data-clear]", el).addEventListener("click", () => { filters = {}; page = 1; $("form", el).querySelectorAll("input, select").forEach((i) => { i.value = ""; }); load(); });
  await load();
}

function table({ shipments, total, page, pageSize }, can) {
  if (!total) return html`<div class="${css.card} p-12 text-center text-gray-500">No shipments found.</div>`;
  const pages = Math.ceil(total / pageSize);
  return html`<div class="${css.card} overflow-x-auto"><table class="w-full">
    <thead class="border-b border-stroke"><tr>${["Tracking number", "Customer", "Airline", "AWB", "Origin", "Destination", "Status", "Booked", "Est. arrival", "Last updated", "Actions"].map((h) => html`<th class="${css.th}">${h}</th>`)}</tr></thead>
    <tbody class="divide-y divide-stroke">${shipments.map((s) => html`<tr class="hover:bg-gray-50">
      <td class="${css.td} whitespace-nowrap"><a class="${css.link}" href="#/shipments/${s.id}">${s.trackingNumber}</a>${s.isTest && html`<div class="mt-1">${testPill()}</div>`}</td>
      <td class="${css.td}">${s.customerName}${s.customerCompany && html`<div class="text-gray-400">${s.customerCompany}</div>`}</td>
      <td class="${css.td}">${s.airlineName ?? "—"}</td><td class="${css.td} whitespace-nowrap">${s.airlineAwb ?? "—"}</td>
      <td class="${css.td}">${s.origin}</td><td class="${css.td}">${s.destination}</td>
      <td class="${css.td}">${statusPill(s.currentStatus)}${s.syncFailures > 0 && html`<div class="mt-1">${pill("Sync failing", "red")}</div>`}</td>
      <td class="${css.td} whitespace-nowrap">${date(s.bookingDate)}</td><td class="${css.td} whitespace-nowrap">${date(s.estimatedArrival)}</td>
      <td class="${css.td} whitespace-nowrap">${dateTime(s.updatedAt)}</td>
      <td class="${css.td} whitespace-nowrap"><a class="${css.link}" href="#/shipments/${s.id}">View</a>${can("staff") && html`<a class="${css.link} ml-3" href="#/shipments/${s.id}/edit">Edit</a>`}</td></tr>`)}</tbody></table></div>
    <div class="flex items-center justify-between mt-4 text-sm text-gray-500"><span>${total} shipment${total === 1 ? "" : "s"} · page ${page} of ${pages}</span>
      <span class="flex gap-3">${page > 1 && html`<button data-page="${page - 1}" class="${css.secondary}">Previous</button>`}${page < pages && html`<button data-page="${page + 1}" class="${css.secondary}">Next</button>`}</span></div>`;
}
