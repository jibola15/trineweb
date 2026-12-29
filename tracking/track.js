/*
 * Shipment tracking for track-shipment.html. Talks to POST /api/track (the API in jibz-api/).
 *   <script src="tracking/track.js" data-api="https://trineweb.vercel.app" defer></script>
 * Everything shown comes from that response and is escaped before display.
 */
(function () {
  "use strict";
  const API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "" : (document.currentScript.dataset.api || "").replace(/\/+$/, "");
  const form = document.getElementById("track-form");
  const input = document.getElementById("track-number");
  const message = document.getElementById("track-message");
  const results = document.getElementById("track-results");
  const button = form.querySelector("button");
  const buttonLabel = button.innerHTML;
  const intro = results.innerHTML;

  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const icon = (name, cls) => `<i data-lucide="${name}" class="${cls}"></i>`;
  const day = (iso) => (iso ? new Date(iso.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null);
  const stamp = (iso) => (iso ? `${day(iso)}, ${iso.slice(11, 16)} UTC` : null);

  const TONE = {
    delivered: ["bg-green-50 text-green-700 border-green-200", "check-circle-2"],
    delayed: ["bg-amber-50 text-amber-700 border-amber-200", "clock"],
    exception: ["bg-red-50 text-red-700 border-red-200", "alert-triangle"],
    cancelled: ["bg-red-50 text-red-700 border-red-200", "x-circle"],
  };
  const tone = (code) => TONE[code] || ["bg-blue-50 text-primary border-blue-200", "plane"];

  function showError(text) {
    message.innerHTML = `<div class="flex items-start gap-3 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-[15px]">${icon("alert-circle", "w-5 h-5 mt-0.5 shrink-0")}<span>${esc(text)}</span></div>`;
    input.setAttribute("aria-invalid", "true");
    drawIcons();
  }
  function clearError() { message.innerHTML = ""; input.removeAttribute("aria-invalid"); }
  function drawIcons() { if (window.lucide) window.lucide.createIcons(); }

  const CARD = "bg-white rounded-2xl border border-stroke p-6 md:p-7";
  const heading = (text) => `<h2 class="font-title font-bold text-title text-lg mb-5">${text}</h2>`;
  const notice = (name, colours, html) => `<div class="flex items-start gap-3 rounded-xl border px-4 py-3 text-[15px] ${colours}">${icon(name, "w-5 h-5 mt-0.5 shrink-0")}<div>${html}</div></div>`;

  function summary(s) {
    const [colours, name] = tone(s.status.code);
    const place = (label, p, align) => `<div class="min-w-0 ${align}"><p class="text-xs font-bold uppercase tracking-wide text-gray-400">${label}</p><p class="font-title font-bold text-title text-lg break-words">${esc(p.place)}</p><p class="text-sm text-gray-500">${esc(p.country)}</p></div>`;
    const facts = [
      [s.courier ? "Courier" : "Airline", s.airline], [s.courier ? "Waybill number" : "Airline AWB number", s.awb], ["Shipment type", s.shipmentType], ["Booking date", day(s.bookingDate)],
      ["Estimated arrival", s.status.code === "delivered" ? null : day(s.estimatedArrival) || "To be confirmed"], ["Last tracking update", stamp(s.lastUpdate)],
    ].filter((f) => f[1]);
    return `<div class="${CARD}">
      <div class="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-stroke">
        <div><p class="text-xs font-bold uppercase tracking-wide text-gray-400">Tracking number</p>
          <h2 id="track-heading" tabindex="-1" class="font-title font-extrabold text-2xl md:text-3xl text-title outline-none">${esc(s.trackingNumber)}</h2></div>
        <span class="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold ${colours}">${icon(name, "w-4 h-4")}${esc(s.status.label)}</span>
      </div>
      <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-4 py-6 border-b border-stroke">${place("Origin", s.origin, "")}${icon("arrow-right", "w-5 h-5 text-primary")}${place("Destination", s.destination, "text-right")}</div>
      <dl class="grid grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-5 pt-6">${facts.map((f) => `<div class="min-w-0"><dt class="text-xs font-bold uppercase tracking-wide text-gray-400">${f[0]}</dt><dd class="text-title font-semibold text-base mt-0.5 break-words">${esc(f[1])}</dd></div>`).join("")}</dl>
      ${s.courier ? `<a href="${esc(s.courier.url)}" target="_blank" rel="noopener noreferrer" class="mt-6 inline-flex items-center gap-2 bg-primary hover:bg-primary-dark text-white text-[15px] font-semibold px-5 py-3 rounded-lg transition-colors">Track live on ${esc(s.courier.name)}${icon("external-link", "w-4 h-4")}<span class="sr-only">(opens in a new tab)</span></a>` : ""}</div>`;
  }

  function progress(s) {
    if (!s.milestones.length) return "";
    const upcoming = s.milestones.some((m) => m.state === "upcoming");
    const item = (m, i) => {
      const last = i === s.milestones.length - 1;
      const done = m.state === "completed" || (m.state === "current" && m.status === "delivered");
      const dot = done ? `<span class="w-7 h-7 rounded-full bg-primary text-white grid place-items-center">${icon("check", "w-4 h-4")}</span>`
        : m.state === "current" ? '<span class="w-7 h-7 rounded-full border-[3px] border-primary bg-white grid place-items-center ring-4 ring-primary/15"><span class="w-2.5 h-2.5 rounded-full bg-primary"></span></span>'
        : '<span class="w-7 h-7 rounded-full border-2 border-dashed border-gray-300 bg-white"></span>';
      return `<li class="flex gap-4" ${m.state === "current" ? 'aria-current="step"' : ""}><div class="flex flex-col items-center">${dot}${last ? "" : `<span class="flex-1 min-h-[18px] ${m.state === "completed" ? "w-0.5 bg-primary" : "border-l-2 border-dashed border-gray-300"}"></span>`}</div>
        <div class="${last ? "" : "pb-4"}"><p class="text-base leading-7 ${m.state === "upcoming" ? "text-gray-400" : "text-title font-semibold"}">${esc(m.label)}</p>${m.state === "current" ? '<p class="text-xs font-bold text-primary uppercase tracking-wide">Current status</p>' : m.state === "upcoming" ? '<span class="sr-only">Not reached yet</span>' : ""}</div></li>`;
    };
    return `<div class="${CARD}">${heading("Shipment progress")}<ol>${s.milestones.map(item).join("")}</ol>${upcoming ? '<p class="mt-5 pt-4 border-t border-stroke text-sm text-gray-500">Dashed steps are expected next. They have not happened yet.</p>' : ""}</div>`;
  }

  function movements(s) {
    const pending = s.airlineDataPending ? `<div class="mb-5">${notice("info", "bg-blue-50 border-blue-200 text-gray-700", "The airline has not provided tracking information yet. Updates from our team are shown below, and airline updates will appear here once available.")}</div>` : "";
    const events = s.events.map((e, i) => {
      const label = i === 0 ? "bg-primary" : "bg-gray-300";
      const when = [day(e.date), e.time && `${e.time}${e.utcOffset ? ` (UTC${e.utcOffset === "+00:00" ? "" : e.utcOffset.replace(/^([+-])0?(\d+):00$/, "$1$2")})` : ""}`].filter(Boolean).join(", ");
      return `<li class="flex gap-4"><div class="flex flex-col items-center"><span class="w-3 h-3 mt-2 rounded-full shrink-0 ${label}"></span>${i === s.events.length - 1 ? "" : '<span class="w-px flex-1 bg-stroke"></span>'}</div>
        <div class="min-w-0 pb-6"><p class="font-semibold text-title text-base">${esc(e.description)}</p>
        <p class="text-sm text-gray-500">${esc(when)}</p>${e.location ? `<p class="text-sm text-gray-500 flex items-center gap-1.5 mt-0.5">${icon("map-pin", "w-3.5 h-3.5 shrink-0")}${esc(e.location)}</p>` : ""}
        ${e.remarks ? `<p class="text-[15px] mt-1.5 whitespace-pre-line break-words">${esc(e.remarks)}</p>` : ""}<p class="text-xs text-gray-400 mt-1">${e.source === "airline" ? "Airline update" : "Trine Logistics update"}</p></div></li>`;
    }).join("");
    return `<div class="${CARD}">${heading("Movement history")}${pending}${events ? `<ol>${events}</ol>` : '<p class="text-base text-gray-500">No movements have been recorded yet.</p>'}</div>`;
  }

  function flights(s) {
    if (!s.flights.length) return "";
    const time = (iso, ok, past) => (iso ? `${stamp(iso)} <span class="${ok ? "text-green-700" : "text-gray-400"}">(${ok ? past : "estimated"})</span>` : "To be confirmed");
    return `<div class="${CARD}">${heading("Flights")}<ul class="divide-y divide-stroke">${s.flights.map((f) => `<li class="py-4 first:pt-0 last:pb-0 text-[15px]"><p class="font-semibold text-title flex flex-wrap items-center gap-x-2">${icon("plane", "w-4 h-4 text-primary")}${f.flight ? `${esc(f.flight)} · ` : ""}${esc(f.origin)} → ${esc(f.destination)}${f.status === "cancelled" ? '<span class="text-red-700">Cancelled</span>' : ""}</p>
      ${f.status === "cancelled" ? "" : `<p class="text-sm text-gray-500 mt-1">Departure: ${time(f.departure, f.departureConfirmed, "departed")}</p><p class="text-sm text-gray-500">Arrival: ${time(f.arrival, f.arrivalConfirmed, "arrived")}</p>`}</li>`).join("")}</ul></div>`;
  }

  function show(s) {
    const alerts = [];
    if (s.isTestData) alerts.push(notice("flask-conical", "bg-amber-50 border-amber-300 text-amber-800", "<b>Test data.</b> This is not a genuine shipment or live airline information."));
    if (s.status.code === "delayed") alerts.push(notice("clock", "bg-amber-50 border-amber-200 text-amber-800", "Your shipment is delayed. Estimated dates may change."));
    if (s.status.code === "exception") alerts.push(notice("alert-triangle", "bg-red-50 border-red-200 text-red-700", "There is an issue with this shipment. Please contact our team for details."));
    if (s.status.code === "cancelled") alerts.push(notice("x-circle", "bg-red-50 border-red-200 text-red-700", "This shipment has been cancelled."));
    results.innerHTML = `<div class="space-y-6">${alerts.join("")}${summary(s)}<div class="grid lg:grid-cols-5 gap-6 items-start"><div class="lg:col-span-2">${progress(s)}</div><div class="${s.milestones.length ? "lg:col-span-3" : "lg:col-span-5"} space-y-6 min-w-0">${movements(s)}${flights(s)}</div></div>${intro}</div>`;
    drawIcons();
    results.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    document.getElementById("track-heading").focus({ preventScroll: true });
  }

  let latest = 0;
  async function track(number) {
    const mine = ++latest;
    clearError();
    button.disabled = true;
    button.innerHTML = '<span class="inline-flex items-center gap-2"><span class="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin"></span>Searching</span>';
    try {
      const res = await fetch(`${API}/api/track`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ number }), signal: AbortSignal.timeout(25000) });
      const data = await res.json().catch(() => ({}));
      if (mine !== latest) return;
      if (!res.ok || !data.shipment) { results.innerHTML = intro; showError(data.error || "Tracking is temporarily unavailable. Please try again shortly or contact us."); return; }
      const url = new URL(location.href);
      url.searchParams.set("number", data.shipment.trackingNumber);
      setAddress(url);
      show(data.shipment);
    } catch (e) {
      if (mine === latest) { results.innerHTML = intro; showError("We could not reach the tracking service. Check your connection and try again."); }
    } finally {
      if (mine === latest) { button.disabled = false; button.innerHTML = buttonLabel; }
    }
  }
  // Keeps the address shareable and safe to reload.
  function setAddress(url) { history.replaceState(null, "", url); }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const number = input.value.trim();
    if (!number) { showError("Please enter your tracking number."); input.focus(); return; }
    track(number);
  });

  const linked = new URLSearchParams(location.search).get("number");
  if (linked) { input.value = linked.slice(0, 60); track(input.value); }
})();
