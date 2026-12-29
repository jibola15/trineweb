import { api } from "./api.js";
import { PROVIDERS, SOURCES } from "./constants.js";
import { $, css, dateTime, html, mount, pill, toast } from "./ui.js";

export async function settingsPage(el, { can }) {
  const s = await api("GET", "/settings");
  mount(el, html`<h1 class="font-title font-extrabold text-2xl text-title mb-6">Tracking settings</h1><div class="space-y-6 max-w-3xl">
    ${s.mockMode && html`<div class="rounded-xl border border-amber-200 bg-amber-50 text-amber-800 px-4 py-3 text-sm"><b>Mock mode is on.</b> Airline data shown here is simulated and is not live.</div>`}
    <section class="${css.card} p-6"><h2 class="font-title font-bold text-lg text-title mb-4">Customer search</h2>
      <label class="flex gap-3 items-start text-sm"><input type="checkbox" data-awb class="mt-1 accent-primary" ${s.awbSearch ? html`checked` : ""} ${can("admin") ? "" : html`disabled`} /><span><b class="text-title">Allow tracking by airline AWB number</b><br />Customers can use the AWB as well as the Trine tracking number. An AWB shared by several shipments is refused.</span></label></section>
    <section class="${css.card} p-6"><h2 class="font-title font-bold text-lg text-title mb-1">Tracking providers</h2><p class="text-sm text-gray-500 mb-4">Default provider: <b>${PROVIDERS[s.defaultProvider] ?? "Manual updates only"}</b>. API keys are set in the hosting environment, never here.</p>
      <ul class="space-y-3">${s.providers.map((p) => html`<li class="text-sm flex flex-wrap gap-2 items-center"><b class="text-title">${p.label}</b>${p.configured ? pill("Connected", "green") : pill("Not set up", "amber")}${!p.configured && html`<span class="w-full text-gray-500">${p.setupHint}</span>`}</li>`)}
      <li class="text-sm flex flex-wrap gap-2 items-center"><b class="text-title">Customer emails (Resend)</b>${s.emailConfigured ? pill("Connected", "green") : pill("Not set up", "amber")}</li></ul></section>
    <section class="${css.card} p-6"><h2 class="font-title font-bold text-lg text-title mb-4">Synchronisation failures, last 7 days</h2>
      ${s.failures.length ? html`<ul class="space-y-3 text-sm">${s.failures.map((f) => html`<li><a class="${css.link}" href="#/shipments/${f.shipmentId}">${f.trackingNumber}</a> · ${SOURCES[f.provider] ?? f.provider} <span class="text-gray-400">· ${dateTime(f.at)}</span><div class="text-gray-500">${f.error}</div></li>`)}</ul>` : html`<p class="text-sm text-gray-500">None.</p>`}</section></div>`);
  $("[data-awb]", el).addEventListener("change", async (e) => {
    try { await api("PUT", "/settings", { awbSearch: e.target.checked }); toast("Setting saved"); } catch (err) { e.target.checked = !e.target.checked; toast(err.message, "error"); }
  });
}
