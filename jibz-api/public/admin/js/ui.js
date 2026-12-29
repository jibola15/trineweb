import { STATUS } from "./constants.js";

class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const escape = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const render = (v) => (Array.isArray(v) ? v.map(render).join("") : v instanceof Safe ? v.s : v === false || v == null ? "" : escape(v));
/** Template tag that escapes every value unless it was itself built with html``. */
export const html = (parts, ...values) => new Safe(parts.reduce((out, p, i) => out + render(values[i - 1]) + p));

export const $ = (selector, root = document) => root.querySelector(selector);
export const mount = (el, content) => { el.innerHTML = render(content); return el; };

export const css = {
  card: "bg-white rounded-2xl border border-stroke",
  input: "w-full border border-stroke rounded-lg px-3 py-2 text-[15px] bg-white focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20",
  primary: "inline-flex items-center justify-center gap-2 bg-primary hover:bg-primary-dark text-white text-sm font-semibold px-4 py-2.5 rounded-lg transition-colors disabled:opacity-60",
  secondary: "inline-flex items-center justify-center gap-2 border border-stroke bg-white hover:bg-gray-50 text-title text-sm font-semibold px-4 py-2.5 rounded-lg transition-colors disabled:opacity-60",
  danger: "inline-flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold px-4 py-2.5 rounded-lg transition-colors disabled:opacity-60",
  link: "text-primary font-semibold hover:underline",
  th: "text-left text-xs font-bold uppercase tracking-wide text-gray-400 px-4 py-3 whitespace-nowrap",
  td: "px-4 py-3 text-sm align-top",
};

const TONES = { blue: "bg-blue-50 text-primary", green: "bg-green-50 text-green-700", amber: "bg-amber-50 text-amber-700", red: "bg-red-50 text-red-700", gray: "bg-gray-100 text-gray-600" };
export const pill = (text, tone = "gray") => html`<span class="inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${TONES[tone]}">${text}</span>`;
export const statusPill = (s) => pill(STATUS[s] ?? s, s === "delivered" ? "green" : s === "delayed" ? "amber" : s === "exception" || s === "cancelled" ? "red" : "blue");
export const testPill = () => pill("TEST DATA", "amber");

export const date = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—");
export const dateTime = (d) => (d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

export const spinner = () => html`<div class="py-16 text-center text-gray-400"><span class="inline-block w-7 h-7 border-[3px] border-stroke border-t-primary rounded-full animate-spin"></span><p class="mt-3 text-sm">Loading…</p></div>`;
export const errorBox = (message) => html`<div role="alert" class="rounded-xl border border-red-200 bg-red-50 text-red-700 px-4 py-3 text-sm">${message}</div>`;

let id = 0;
/** One labelled form control. type: text, date, time, email, tel, password, textarea, select, checkbox. */
export function field({ name, label, type = "text", value = "", options = [], required, hint, wide, ...attrs }) {
  const fid = `f${++id}`;
  const extra = Object.entries(attrs).map(([k, v]) => html` ${k}="${v}"`);
  if (type === "checkbox") {
    return html`<label class="flex items-start gap-2.5 text-sm ${wide ? "sm:col-span-2" : ""}"><input type="checkbox" name="${name}" ${value ? html`checked` : ""} class="mt-1 accent-primary" /><span>${label}${hint ? html`<span class="block text-gray-400">${hint}</span>` : ""}</span></label>`;
  }
  const control = type === "textarea"
    ? html`<textarea id="${fid}" name="${name}" rows="3" class="${css.input}" ${required ? html`required` : ""}${extra}>${value}</textarea>`
    : type === "select"
      ? html`<select id="${fid}" name="${name}" class="${css.input}" ${required ? html`required` : ""}>${options.map(([v, l]) => html`<option value="${v}" ${String(v) === String(value ?? "") ? html`selected` : ""}>${l}</option>`)}</select>`
      : html`<input id="${fid}" name="${name}" type="${type}" value="${value}" class="${css.input}" ${required ? html`required` : ""}${extra} />`;
  return html`<div class="${wide ? "sm:col-span-2" : ""}"><label for="${fid}" class="block text-sm font-semibold text-title mb-1">${label}${required ? html` <span class="text-red-600">*</span>` : ""}</label>${control}${hint ? html`<p class="text-xs text-gray-400 mt-1">${hint}</p>` : ""}</div>`;
}

/** Form values as an object; checkboxes become booleans. */
export const formData = (form) => Object.fromEntries([...form.elements].filter((e) => e.name).map((e) => [e.name, e.type === "checkbox" ? e.checked : e.value]));

let toastTimer;
export function toast(message, tone = "ok") {
  mount($("#toast"), html`<div class="rounded-xl shadow-lg px-5 py-3 text-sm font-semibold text-white ${tone === "error" ? "bg-red-600" : tone === "warn" ? "bg-amber-600" : "bg-title"}">${message}</div>`);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => mount($("#toast"), ""), tone === "ok" ? 4000 : 8000);
}

/** Runs an async action with the button disabled, showing any error as a toast. */
export async function busy(button, action) {
  if (button) button.disabled = true;
  try { return await action(); } catch (e) { toast(e.message, "error"); } finally { if (button?.isConnected) button.disabled = false; }
}

/** Modal form. onSubmit receives the values and may throw to keep the dialog open with a message. */
export function dialog({ title, body, submit, tone = "primary", onSubmit, onOpen }) {
  const el = document.createElement("dialog");
  el.className = "rounded-2xl p-0 w-[min(640px,94vw)] max-h-[92vh] backdrop:bg-black/40";
  mount(el, html`<form method="dialog" class="p-6">
    <h2 class="font-title font-bold text-xl text-title mb-5">${title}</h2>
    <div class="grid sm:grid-cols-2 gap-4">${body}</div>
    <div data-error class="mt-4"></div>
    <div class="flex justify-end gap-3 mt-6"><button type="button" data-cancel class="${css.secondary}">Cancel</button><button class="${css[tone]}">${submit}</button></div></form>`);
  document.body.append(el);
  el.addEventListener("close", () => el.remove());
  $("[data-cancel]", el).addEventListener("click", () => el.close());
  $("form", el).addEventListener("submit", async (e) => {
    e.preventDefault();
    const button = e.submitter;
    button.disabled = true;
    try { await onSubmit(formData(e.target)); el.close(); } catch (err) { mount($("[data-error]", el), errorBox(err.message)); button.disabled = false; }
  });
  onOpen?.(el);
  el.showModal();
}
