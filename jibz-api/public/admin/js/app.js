import { api } from "./api.js";
import { airlinesPage } from "./airlines.js";
import { ROLES } from "./constants.js";
import { settingsPage } from "./settings.js";
import { shipmentPage } from "./shipment.js";
import { shipmentForm } from "./shipment-form.js";
import { shipmentsPage } from "./shipments.js";
import { $, css, errorBox, field, formData, html, mount, spinner } from "./ui.js";
import { usersPage } from "./users.js";

const app = $("#app");
let user = null;

const RANK = { viewer: 0, staff: 1, admin: 2 };
/** Hides controls the user cannot use. The server enforces the same rules on every request. */
const can = (role) => RANK[user.role] >= RANK[role];

const PAGES = [
  [/^\/shipments$/, shipmentsPage, "viewer"],
  [/^\/shipments\/new$/, shipmentForm, "staff"],
  [/^\/shipments\/([0-9a-f-]{36})$/, shipmentPage, "viewer"],
  [/^\/shipments\/([0-9a-f-]{36})\/edit$/, shipmentForm, "staff"],
  [/^\/airlines$/, airlinesPage, "viewer"],
  [/^\/users$/, usersPage, "admin"],
  [/^\/settings$/, settingsPage, "viewer"],
];

function signInPage() {
  mount(app, html`<main class="min-h-screen grid place-items-center px-4"><div class="${css.card} w-full max-w-sm p-8 shadow-xl shadow-primary/5">
    <img src="/admin/logo.png" alt="Trine Logistics" class="h-16 mx-auto mb-4" />
    <h1 class="font-title font-extrabold text-xl text-title text-center mb-6">Shipment administration</h1>
    <form class="space-y-4">
      ${field({ name: "email", label: "Email", type: "email", required: true, autocomplete: "username" })}
      ${field({ name: "password", label: "Password", type: "password", required: true, autocomplete: "current-password" })}
      <div data-error></div><button class="${css.primary} w-full">Sign in</button></form></div></main>`);
  $("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    e.submitter.disabled = true;
    try { user = (await api("POST", "/login", formData(e.target))).user; layout(); } catch (err) {
      mount($("[data-error]"), errorBox(err.message));
      e.submitter.disabled = false;
    }
  });
}

function layout() {
  const links = [["/shipments", "Shipments"], ["/airlines", "Airlines"], ...(can("admin") ? [["/users", "Users"]] : []), ["/settings", "Tracking settings"]];
  mount(app, html`<header class="bg-white border-b border-stroke sticky top-0 z-30"><div class="max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-wrap items-center gap-x-6 min-h-16">
      <a href="#/shipments" class="shrink-0"><img src="/admin/logo.png" alt="Trine Logistics" class="h-14" /></a>
      <nav class="flex gap-5 overflow-x-auto order-last sm:order-none w-full sm:w-auto pb-3 sm:pb-0">${links.map(([href, label]) => html`<a data-nav="${href}" href="#${href}" class="whitespace-nowrap text-[15px] font-medium hover:text-primary">${label}</a>`)}</nav>
      <div class="ml-auto flex items-center gap-4 text-sm"><span class="hidden sm:block text-right leading-tight"><b class="text-title">${user.name}</b><br /><span class="text-gray-400">${ROLES[user.role]}</span></span>
      <button data-signout class="${css.link}">Sign out</button></div></div></header>
    <main id="page" class="max-w-[1440px] mx-auto px-4 sm:px-6 py-8"></main>`);
  $("[data-signout]").addEventListener("click", async () => { await api("POST", "/logout", {}).catch(() => {}); user = null; signInPage(); });
  route();
}

let visit = 0;
async function route() {
  if (!user) return;
  const path = location.hash.slice(1).split("?")[0] || "/shipments";
  document.querySelectorAll("[data-nav]").forEach((a) => {
    const active = path.startsWith(a.dataset.nav);
    a.classList.toggle("text-primary", active);
    if (active) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  // Each page draws into its own element, so a slow page cannot overwrite the one opened after it.
  const mine = ++visit;
  const el = mount(document.createElement("div"), spinner());
  $("#page").replaceChildren(el);
  const page = PAGES.find(([re, , role]) => re.test(path) && can(role));
  if (!page) return mount(el, errorBox("Page not found"));
  try { await page[1](el, { id: page[0].exec(path)[1], can, user, reload: () => { if (mine === visit) route(); } }); } catch (e) { mount(el, errorBox(e.message)); }
}

window.addEventListener("hashchange", route);
window.addEventListener("signed-out", () => { if (user) { user = null; signInPage(); } });

try { user = (await api("GET", "/me")).user; layout(); } catch { signInPage(); }
