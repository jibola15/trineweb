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

/** Centred card used by the pages shown before signing in. */
const card = (title, content) => mount(app, html`<main class="min-h-screen grid place-items-center px-4"><div class="${css.card} w-full max-w-sm p-8 shadow-xl shadow-primary/5">
    <img src="/admin/logo.png" alt="Trine Logistics" class="h-16 mx-auto mb-4" />
    <h1 class="font-title font-extrabold text-xl text-title text-center mb-6">${title}</h1>${content}</div></main>`);

/** Submits the form on the current card, showing any error in it. */
const onSubmit = (action) => $("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  e.submitter.disabled = true;
  try { await action(formData(e.target)); } catch (err) {
    mount($("[data-error]"), errorBox(err.message));
    e.submitter.disabled = false;
  }
});

const backLink = (text = "Back to sign in") => html`<p class="text-center text-sm mt-5"><button type="button" data-back class="${css.link}">${text}</button></p>`;
const onBack = () => $("[data-back]").addEventListener("click", () => signInPage());

function signInPage(notice) {
  card("Shipment administration", html`${notice ? html`<p role="status" class="rounded-xl border border-green-200 bg-green-50 text-green-700 px-4 py-3 text-sm mb-4">${notice}</p>` : ""}
    <form class="space-y-4">
      ${field({ name: "email", label: "Email", type: "email", required: true, autocomplete: "username" })}
      ${field({ name: "password", label: "Password", type: "password", required: true, autocomplete: "current-password" })}
      <div data-error></div><button class="${css.primary} w-full">Sign in</button></form>
    <p class="text-center text-sm mt-5"><button type="button" data-forgot class="${css.link}">Forgot password?</button></p>`);
  onSubmit(async (v) => { user = (await api("POST", "/login", v)).user; layout(); });
  $("[data-forgot]").addEventListener("click", () => forgotPage($("[name=email]").value));
}

function forgotPage(email = "") {
  card("Reset your password", html`<form class="space-y-4">
      <p class="text-sm text-gray-500">Enter your email and we'll send you a link to choose a new password.</p>
      ${field({ name: "email", label: "Email", type: "email", value: email, required: true, autocomplete: "username" })}
      <div data-error></div><button class="${css.primary} w-full">Send reset link</button></form>${backLink()}`);
  onBack();
  onSubmit(async (v) => {
    await api("POST", "/forgot-password", v);
    card("Check your email", html`<p role="status" class="text-sm text-gray-500 text-center">If ${v.email} has an account, a reset link is on its way. It expires in 30 minutes. Check your junk folder if you don't see it.</p>${backLink()}`);
    onBack();
  });
}

function resetPage(token) {
  card("Choose a new password", html`<form class="space-y-4">
      ${field({ name: "password", label: "New password", type: "password", required: true, minlength: 12, maxlength: 200, autocomplete: "new-password", hint: "At least 12 characters." })}
      ${field({ name: "confirm", label: "Repeat new password", type: "password", required: true, autocomplete: "new-password" })}
      <div data-error></div><button class="${css.primary} w-full">Save password</button></form>${backLink()}`);
  onBack();
  onSubmit(async ({ password, confirm }) => {
    if (password !== confirm) throw new Error("The passwords do not match");
    await api("POST", "/reset-password", { token, password });
    user = null;
    signInPage("Password changed. Please sign in.");
  });
}

/** Opens the reset form if the address is an emailed reset link, and removes the token from the address bar and history. */
function openResetLink() {
  const token = /^#\/reset-password\?token=([\w.-]+)$/.exec(location.hash)?.[1];
  if (!token) return false;
  history.replaceState(null, "", location.pathname);
  user = null;
  resetPage(token);
  return true;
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

window.addEventListener("hashchange", () => { if (!openResetLink()) route(); });
window.addEventListener("signed-out", () => { if (user) { user = null; signInPage(); } });

if (!openResetLink()) { try { user = (await api("GET", "/me")).user; layout(); } catch { signInPage(); } }
