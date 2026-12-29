import { api } from "./api.js";
import { STATUS, TYPES } from "./constants.js";
import { $, css, errorBox, field, formData, html, mount, toast } from "./ui.js";

const today = () => new Date().toLocaleDateString("en-CA");
const section = (title, fields) => html`<section class="${css.card} p-6"><h2 class="font-title font-bold text-lg text-title mb-4">${title}</h2><div class="grid sm:grid-cols-2 gap-4">${fields}</div></section>`;

/** Create and edit share this form; the status is only chosen when creating. */
export async function shipmentForm(el, { id }) {
  const [{ airlines }, detail] = await Promise.all([api("GET", "/airlines"), id ? api("GET", `/shipments/${id}`) : null]);
  const s = detail?.shipment ?? { shipmentType: "air_freight", originCountry: "Nigeria", bookingDate: today(), notifyCustomer: true };
  const choices = airlines.filter((a) => a.isActive || a.id === s.airlineId);
  mount(el, html`<h1 class="font-title font-extrabold text-2xl text-title">${id ? `Edit ${s.trackingNumber}` : "Create shipment"}</h1>
    <p class="text-gray-500 mb-6">${id ? "To change the status, add a milestone from the shipment page." : "A unique tracking number is generated when you save."}</p>
    <form class="space-y-6 max-w-4xl">
      ${section("Customer", [
        field({ name: "customerName", label: "Customer name", value: s.customerName, required: true, maxlength: 160 }),
        field({ name: "customerCompany", label: "Company", value: s.customerCompany, maxlength: 160 }),
        field({ name: "customerEmail", label: "Email address", type: "email", value: s.customerEmail }),
        field({ name: "customerPhone", label: "Phone number", type: "tel", value: s.customerPhone }),
        field({ name: "customerReference", label: "Customer reference", value: s.customerReference, maxlength: 80 }),
        field({ name: "notifyCustomer", label: "Email the customer when the status changes", type: "checkbox", value: s.notifyCustomer, wide: true }),
      ])}
      ${section("Route and dates", [
        field({ name: "origin", label: "Origin city / airport", value: s.origin, required: true, hint: "Shown to the customer, e.g. Lagos (LOS)" }),
        field({ name: "originCountry", label: "Origin country", value: s.originCountry, required: true }),
        field({ name: "destination", label: "Destination city / airport", value: s.destination, required: true }),
        field({ name: "destinationCountry", label: "Destination country", value: s.destinationCountry, required: true }),
        field({ name: "originAirport", label: "Origin airport code", value: s.originAirport, maxlength: 3, placeholder: "LOS", hint: "Three letters. Helps read airline updates correctly." }),
        field({ name: "destinationAirport", label: "Destination airport code", value: s.destinationAirport, maxlength: 3, placeholder: "LHR" }),
        field({ name: "bookingDate", label: "Booking date", type: "date", value: s.bookingDate, required: true }),
        field({ name: "estimatedArrival", label: "Estimated arrival date", type: "date", value: s.estimatedArrival }),
      ])}
      ${section("Shipment", [
        field({ name: "shipmentType", label: "Shipment type", type: "select", value: s.shipmentType, options: Object.entries(TYPES) }),
        field({ name: "airlineId", label: "Airline", type: "select", value: s.airlineId, options: [["", "None"], ...choices.map((a) => [a.id, a.airlineName])], hint: " " }),
        field({ name: "airlineAwb", label: "Airline AWB or DHL waybill number", value: s.airlineAwb, placeholder: "235-12345675" }),
        field({ name: "houseAwb", label: "House AWB number", value: s.houseAwb, hint: "Only for consolidated shipments" }),
        !id && field({ name: "currentStatus", label: "Current status", type: "select", value: "booking_confirmed", options: Object.entries(STATUS) }),
        field({ name: "description", label: "Shipment description", type: "textarea", value: s.description, wide: true }),
        field({ name: "internalNotes", label: "Internal notes", type: "textarea", value: s.internalNotes, wide: true, hint: "Staff only. Never shown to customers." }),
      ])}
      <div data-error></div>
      <div class="flex gap-3"><button class="${css.primary}">${id ? "Save changes" : "Create shipment"}</button><a href="#/shipments${id ? `/${id}` : ""}" class="${css.secondary}">Cancel</a></div></form>`);

  const select = $("[name=airlineId]", el);
  const showFormat = () => {
    const a = choices.find((x) => x.id === select.value);
    select.nextElementSibling.textContent = a?.waybillHint ? a.waybillHint : a ? `AWB format ${a.awbFormat}${a.awbPrefixes.length ? `, starting ${a.awbPrefixes.join(" or ")}` : ""}` : "";
  };
  select.addEventListener("change", showFormat);
  showFormat();

  $("form", el).addEventListener("submit", async (e) => {
    e.preventDefault();
    e.submitter.disabled = true;
    try {
      const { shipment, warnings } = await api(id ? "PUT" : "POST", id ? `/shipments/${id}` : "/shipments", formData(e.target));
      toast(warnings.length ? warnings.join(" ") : id ? "Changes saved" : `Created ${shipment.trackingNumber}`, warnings.length ? "warn" : "ok");
      location.hash = `/shipments/${shipment.id}`;
    } catch (err) {
      mount($("[data-error]", el), errorBox(err.message));
      e.submitter.disabled = false;
    }
  });
}
