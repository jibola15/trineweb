import { api } from "./api.js";
import { PROVIDERS } from "./constants.js";
import { css, dialog, field, html, mount, pill, toast } from "./ui.js";

const STATE = { live: ["Connected", "green"], mock: ["Mock data", "amber"], not_configured: ["Setup needed", "red"], manual: ["Manual", "gray"], inactive: ["Inactive", "gray"] };

export async function airlinesPage(el, { can, reload }) {
  const { airlines } = await api("GET", "/airlines");
  mount(el, html`<div class="flex flex-wrap items-center justify-between gap-4 mb-6"><h1 class="font-title font-extrabold text-2xl text-title">Airlines</h1>${can("admin") && html`<button data-edit="" class="${css.primary}">Add airline</button>`}</div>
    <div class="${css.card} overflow-x-auto"><table class="w-full"><thead class="border-b border-stroke"><tr>${["Airline", "Code", "AWB format", "Tracking provider", "Integration", ""].map((h) => html`<th class="${css.th}">${h}</th>`)}</tr></thead>
    <tbody class="divide-y divide-stroke">${airlines.map((a) => html`<tr class="${a.isActive ? "" : "opacity-60"}"><td class="${css.td} font-semibold text-title">${a.airlineName}</td><td class="${css.td}">${a.airlineCode}</td>
      <td class="${css.td}">${a.waybillHint ?? a.awbFormat}${!a.waybillHint && a.awbPrefixes.length > 0 && html`<div class="text-gray-400">Starts ${a.awbPrefixes.join(", ")}</div>`}</td><td class="${css.td}">${PROVIDERS[a.trackingProvider]}</td>
      <td class="${css.td}">${pill(...STATE[a.integration.state])}<div class="text-gray-400 mt-1 max-w-xs">${a.integration.detail}</div></td>
      <td class="${css.td}">${can("admin") && html`<button data-edit="${a.id}" class="${css.link}">Edit</button>`}</td></tr>`)}</tbody></table></div>`);

  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-edit]");
    if (!b) return;
    const a = airlines.find((x) => x.id === b.dataset.edit) ?? { awbFormat: "###-########", awbPrefixes: [], trackingProvider: "default", isActive: true };
    dialog({
      title: a.id ? `Edit ${a.airlineName}` : "Add airline", submit: "Save airline",
      body: [
        field({ name: "airlineName", label: "Airline name", value: a.airlineName, required: true }),
        field({ name: "airlineCode", label: "Airline code", value: a.airlineCode, required: true, maxlength: 3, placeholder: "TK" }),
        field({ name: "trackingProvider", label: "Tracking provider", type: "select", value: a.trackingProvider, options: Object.entries(PROVIDERS), wide: true }),
        field({ name: "awbPrefixes", label: "AWB prefixes", value: a.awbPrefixes.join(", "), placeholder: "235", hint: "Three digits each, separated by commas. Blank accepts any." }),
        field({ name: "awbFormat", label: "AWB format", value: a.awbFormat, required: true, hint: "# stands for a digit." }),
        field({ name: "isActive", label: "Active", type: "checkbox", value: a.isActive, wide: true, hint: "Inactive airlines cannot be chosen for new shipments and are not synchronised." }),
      ],
      onSubmit: async (v) => {
        const body = { ...v, awbPrefixes: v.awbPrefixes.split(/[\s,]+/).filter(Boolean) };
        await api(a.id ? "PUT" : "POST", a.id ? `/airlines/${a.id}` : "/airlines", body);
        toast("Airline saved");
        reload();
      },
    });
  });
}
