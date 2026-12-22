/*!
 * Jibz – Trine Logistics AI Assistant · chat widget (Stage 1)
 * Self-contained: no dependencies, styles isolated in a Shadow DOM so the host page is never affected.
 *
 * Embed (one line, before </body>):
 *   <script src="jibz/widget.js" data-api="https://YOUR-JIBZ-API.vercel.app" data-region="ng" defer></script>
 *   data-region: "ng" (Nigeria) | "uk" (United Kingdom). data-api: the deployed jibz-api URL (omit = same origin).
 */
(function () {
  "use strict";
  if (window.__jibzLoaded) return;
  window.__jibzLoaded = true;

  var script = document.currentScript || document.querySelector('script[src*="jibz/widget.js"]');
  var API = ((script && script.getAttribute("data-api")) || "").replace(/\/+$/, "");
  var REGION = (script && script.getAttribute("data-region")) || (/uk\.html/i.test(location.pathname) ? "uk" : "ng");
  var STORE_KEY = "jibz:" + REGION;
  var MAX_CHARS = 2000;

  var CONTACT = REGION === "uk"
    ? { phone: "+44 7919 894 569", tel: "+447919894569", wa: "https://wa.me/447846610417", email: "info@trinelogistics.com" }
    : { phone: "+234 803 355 9740", tel: "+2348033559740", wa: "https://wa.me/2348033559740", email: "info@trinelogistics.com" };
  var COMPANY = REGION === "uk" ? "Trine Logistics" : "Trine Logistics Nigeria Limited";

  var WELCOME =
    "Hello! Welcome to " + COMPANY + ".\n\nI'm **Jibz**, your virtual logistics assistant.\n\n" +
    "I can help you with Dangerous Goods packaging, labelling, documentation, international freight forwarding, shipping enquiries and quotations.\n\n" +
    "Tell me what you would like to ship or the logistics service you require, and I'll guide you through the process.";
  var STARTERS = [
    "I want to ship dangerous goods.",
    "I need UN-certified packaging.",
    "I need dangerous goods labelling.",
    "I need a Shipper's Declaration.",
    "I want to ship chemicals by air.",
    "I need lithium battery shipping assistance.",
    "I need international air freight.",
  ].concat(REGION === "ng" ? ["I need sea freight.", "I need customs clearance."] : []).concat([
    "I want a shipping quotation.",
    "I want to speak with your logistics team.",
  ]);

  // ───────────── state ─────────────
  var state = load() || { conversationId: null, messages: [], open: false, teaserShown: false };
  var busy = false;

  function load() { try { return JSON.parse(sessionStorage.getItem(STORE_KEY) || "null"); } catch (e) { return null; } }
  function save() { try { sessionStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ } }

  // ───────────── DOM ─────────────
  var host = document.createElement("div");
  host.id = "jibz-assistant";
  host.style.cssText = "position:fixed;z-index:2147483000;bottom:0;right:0;width:0;height:0;";
  var root = host.attachShadow({ mode: "open" });

  var ICON = {
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    min: '<path d="m6 9 6 6 6-6"/>',
    refresh: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    human: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
  };
  function svg(name, size) {
    return '<svg aria-hidden="true" width="' + (size || 18) + '" height="' + (size || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICON[name] + "</svg>";
  }

  root.innerHTML =
    "<style>" +
    ":host{all:initial}" +
    "*{box-sizing:border-box;font-family:Urbanist,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}" +
    "button{font:inherit;cursor:pointer}" +
    ".launcher{position:fixed;right:28px;bottom:28px;width:60px;height:60px;border-radius:50%;border:none;background:#146ef5;color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 24px rgba(20,110,245,.45);transition:transform .2s,box-shadow .2s}" +
    ".launcher:hover{transform:scale(1.06);box-shadow:0 8px 28px rgba(20,110,245,.55)}" +
    ".launcher:focus-visible,.icon-btn:focus-visible,.chip:focus-visible,.send:focus-visible,.btn:focus-visible{outline:3px solid #9cc2fb;outline-offset:2px}" +
    ".launcher .badge{position:absolute;top:-2px;right:-2px;width:22px;height:22px;border-radius:50%;background:#fff;color:#146ef5;font:800 12px 'Inter Tight',sans-serif;display:flex;align-items:center;justify-content:center;border:2px solid #146ef5}" +
    ".teaser{position:fixed;right:100px;bottom:40px;max-width:230px;background:#fff;color:#080808;border:1px solid #e0e6eb;border-radius:14px;padding:10px 14px;font-size:14px;box-shadow:0 8px 30px rgba(0,0,0,.12);animation:pop .25s ease-out}" +
    ".teaser button{position:absolute;top:2px;right:4px;border:none;background:none;color:#999;font-size:16px;line-height:1;padding:4px}" +
    ".panel{position:fixed;right:28px;bottom:100px;width:390px;height:min(640px,calc(100vh - 130px));background:#fff;border:1px solid #e0e6eb;border-radius:20px;box-shadow:0 16px 50px rgba(8,8,8,.18);display:flex;flex-direction:column;overflow:hidden;animation:pop .2s ease-out}" +
    "@keyframes pop{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}" +
    ".hdr{background:#146ef5;color:#fff;padding:12px 10px 12px 14px;display:flex;align-items:center;gap:10px}" +
    ".avatar{width:38px;height:38px;border-radius:50%;background:#fff;color:#146ef5;display:flex;align-items:center;justify-content:center;font:800 17px 'Inter Tight',sans-serif;flex-shrink:0}" +
    ".avatar.sm{width:28px;height:28px;font-size:13px;background:#e8f0fe}" +
    ".ttl{flex:1;min-width:0}.ttl b{display:block;font:800 15px 'Inter Tight',sans-serif}.ttl span{font-size:12px;opacity:.9;display:flex;align-items:center;gap:5px}" +
    ".dot{width:7px;height:7px;border-radius:50%;background:#4ade80}.dot.off{background:#fbbf24}" +
    ".icon-btn{border:none;background:transparent;color:#fff;width:34px;height:34px;border-radius:9px;display:flex;align-items:center;justify-content:center}" +
    ".icon-btn:hover{background:rgba(255,255,255,.16)}" +
    ".log{flex:1;overflow-y:auto;padding:16px 14px;background:#f7f7f7;display:flex;flex-direction:column;gap:12px;scroll-behavior:smooth}" +
    ".row{display:flex;gap:8px;align-items:flex-end;max-width:100%}.row.user{justify-content:flex-end}" +
    ".bubble{max-width:82%;padding:10px 13px;border-radius:16px;font-size:14.5px;line-height:1.5;color:#1f2430;background:#fff;border:1px solid #e0e6eb;border-bottom-left-radius:5px;overflow-wrap:anywhere}" +
    ".row.user .bubble{background:#146ef5;color:#fff;border-color:#146ef5;border-bottom-left-radius:16px;border-bottom-right-radius:5px}" +
    ".bubble p{margin:0 0 8px}.bubble p:last-child{margin:0}.bubble ul,.bubble ol{margin:4px 0 8px;padding-left:20px}.bubble li{margin:2px 0}" +
    ".bubble a{color:#146ef5}.row.user .bubble a{color:#fff}.bubble em{color:#5b6475;font-size:13px}" +
    ".time{font-size:11px;color:#8a93a3;margin:3px 4px 0}.row.user .time{text-align:right}" +
    ".col{display:flex;flex-direction:column;max-width:100%;min-width:0}.row.user .col{align-items:flex-end}" +
    ".chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 0 0 36px}" +
    ".chip{border:1px solid #c9dcfb;background:#fff;color:#146ef5;border-radius:999px;padding:6px 11px;font-size:13px;font-weight:600;text-align:left}" +
    ".chip:hover{background:#eef4ff}" +
    ".typing{display:flex;gap:4px;padding:12px 14px}.typing i{width:7px;height:7px;border-radius:50%;background:#9aa6b8;animation:b 1.2s infinite}" +
    ".typing i:nth-child(2){animation-delay:.15s}.typing i:nth-child(3){animation-delay:.3s}" +
    "@keyframes b{0%,60%,100%{transform:none;opacity:.5}30%{transform:translateY(-4px);opacity:1}}" +
    ".card{margin-left:36px;border:1px solid #bbf7d0;background:#f0fdf4;color:#14532d;border-radius:14px;padding:12px 14px;font-size:14px}" +
    ".card b{font:800 16px 'Inter Tight',sans-serif;letter-spacing:.3px;display:block;margin:2px 0}" +
    ".card.err{border-color:#fecaca;background:#fef2f2;color:#7f1d1d}" +
    ".form{margin-left:36px;background:#fff;border:1px solid #e0e6eb;border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px}" +
    ".form input,.form textarea{width:100%;border:1px solid #d5dce4;border-radius:9px;padding:8px 10px;font-size:14px;color:#111}" +
    ".form textarea{min-height:70px;resize:vertical}.form label.c{display:flex;gap:7px;font-size:12px;color:#555;align-items:flex-start}" +
    ".btn{border:none;background:#146ef5;color:#fff;border-radius:10px;padding:9px 14px;font-weight:700;font-size:14px}.btn:disabled{opacity:.6}" +
    ".btn.ghost{background:#eef4ff;color:#146ef5}" +
    ".links{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.links a{font-size:13px;font-weight:600;color:#146ef5;background:#eef4ff;border-radius:8px;padding:5px 9px;text-decoration:none}" +
    ".foot{border-top:1px solid #e0e6eb;padding:10px 12px 8px;background:#fff}" +
    ".inp{display:flex;gap:8px;align-items:flex-end}" +
    "textarea.msg{flex:1;resize:none;border:1px solid #d5dce4;border-radius:12px;padding:10px 12px;font-size:14.5px;line-height:1.4;max-height:120px;min-height:42px;color:#111;outline:none}" +
    "textarea.msg:focus{border-color:#146ef5;box-shadow:0 0 0 3px rgba(20,110,245,.15)}" +
    ".send{width:42px;height:42px;border:none;border-radius:12px;background:#146ef5;color:#fff;display:flex;align-items:center;justify-content:center;flex-shrink:0}" +
    ".send:disabled{background:#a9c6f8;cursor:not-allowed}" +
    ".note{font-size:11px;color:#8a93a3;margin-top:6px;line-height:1.35}" +
    ".toast{margin:0 12px 8px;background:#fef2f2;color:#991b1b;border:1px solid #fecaca;border-radius:10px;padding:8px 10px;font-size:13px;display:flex;gap:8px;align-items:center}" +
    ".toast button{margin-left:auto;border:none;background:#991b1b;color:#fff;border-radius:7px;padding:4px 9px;font-size:12px;font-weight:700}" +
    ".sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}" +
    "@media (max-width:640px){.panel{right:0;bottom:0;width:100vw;height:100dvh;border-radius:0;border:none}.launcher{right:18px;bottom:18px}.teaser{right:88px;bottom:28px}}" +
    "@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}}" +
    "</style>" +
    '<button class="launcher" type="button" aria-label="Open chat with Jibz, Trine Logistics AI assistant" aria-expanded="false" aria-controls="jibz-panel">' + svg("chat", 26) + '<span class="badge" aria-hidden="true">J</span></button>';

  var launcher = root.querySelector(".launcher");
  var panel, log, input, sendBtn, statusDot, statusText, toastBox, teaser;

  function buildPanel() {
    panel = document.createElement("div");
    panel.className = "panel";
    panel.id = "jibz-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Jibz – Trine Logistics AI Assistant");
    panel.innerHTML =
      '<div class="hdr"><div class="avatar" aria-hidden="true">J</div>' +
      '<div class="ttl"><b>Jibz</b><span><i class="dot"></i><em style="font-style:normal" class="st">Trine Logistics AI Assistant</em></span></div>' +
      '<button class="icon-btn" type="button" data-act="human" title="Speak to our team" aria-label="Speak to our team">' + svg("human") + "</button>" +
      '<button class="icon-btn" type="button" data-act="new" title="New conversation" aria-label="Start a new conversation">' + svg("refresh") + "</button>" +
      '<button class="icon-btn" type="button" data-act="min" title="Minimise" aria-label="Minimise chat">' + svg("min") + "</button>" +
      '<button class="icon-btn" type="button" data-act="close" title="Close" aria-label="Close chat">' + svg("close") + "</button></div>" +
      '<div class="log" role="log" aria-live="polite" aria-relevant="additions"></div>' +
      '<div class="toasts"></div>' +
      '<div class="foot"><div class="inp">' +
      '<label class="sr" for="jibz-msg">Message Jibz</label>' +
      '<textarea id="jibz-msg" class="msg" rows="1" maxlength="' + MAX_CHARS + '" placeholder="Type your message…"></textarea>' +
      '<button class="send" type="button" aria-label="Send message" disabled>' + svg("send") + "</button></div>" +
      '<div class="note">Jibz is an AI assistant. Its answers are preliminary guidance, not compliance approval or a quote. Details you share are stored and used by ' + COMPANY + " to handle your enquiry.</div></div>";
    root.appendChild(panel);
    log = panel.querySelector(".log");
    input = panel.querySelector("textarea.msg");
    sendBtn = panel.querySelector(".send");
    statusDot = panel.querySelector(".dot");
    statusText = panel.querySelector(".st");
    toastBox = panel.querySelector(".toasts");

    panel.addEventListener("click", function (e) {
      var b = e.target.closest("[data-act]");
      if (!b) return;
      var act = b.getAttribute("data-act");
      if (act === "min" || act === "close") setOpen(false);
      else if (act === "new") newConversation();
      else if (act === "human") send("I'd like to speak with a member of your logistics team.");
    });
    input.addEventListener("input", function () { autosize(); sendBtn.disabled = busy || !input.value.trim(); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!sendBtn.disabled) send(input.value); }
    });
    sendBtn.addEventListener("click", function () { send(input.value); });
    panel.addEventListener("keydown", function (e) { if (e.key === "Escape") setOpen(false); });
    renderAll();
  }

  function autosize() { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px"; }

  // ───────────── rendering ─────────────
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function inline(s) {
    return s
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[\s(])_(.+?)_(?=[\s).,!?]|$)/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/(^|[\s(])(https:\/\/[^\s<)]+[^\s<).,!?])/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>')
      .replace(/(^|[\s(])([\w.+-]+@[\w-]+\.[\w.-]*\w)/g, '$1<a href="mailto:$2">$2</a>');
  }
  /** Minimal, safe markdown: everything is escaped first; only https links are created. */
  function md(text) {
    var lines = esc(text).split("\n"), out = "", list = null, para = [];
    function flushP() { if (para.length) { out += "<p>" + inline(para.join("<br>")) + "</p>"; para = []; } }
    function flushL() { if (list) { out += "</" + list + ">"; list = null; } }
    lines.forEach(function (l) {
      var ul = l.match(/^\s*[-*•]\s+(.*)$/), ol = l.match(/^\s*\d+[.)]\s+(.*)$/);
      if (ul || ol) {
        flushP();
        var type = ul ? "ul" : "ol";
        if (list !== type) { flushL(); out += "<" + type + ">"; list = type; }
        out += "<li>" + inline((ul || ol)[1]) + "</li>";
      } else if (!l.trim()) { flushP(); flushL(); }
      else { flushL(); para.push(l); }
    });
    flushP(); flushL();
    return out;
  }
  function fmtTime(ts) { try { return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); } catch (e) { return ""; } }

  function renderMessage(m) {
    var row = document.createElement("div");
    if (m.kind === "ref") {
      row.className = "card";
      row.setAttribute("role", "status");
      row.innerHTML = svg("check", 16) + " Enquiry submitted<b>" + esc(m.reference) + "</b>Please keep this reference. Our team will contact you, usually within 2 business hours.";
      return row;
    }
    if (m.kind === "form") return renderFallbackForm(m);
    row.className = "row " + (m.role === "user" ? "user" : "bot");
    row.innerHTML = (m.role === "user" ? "" : '<div class="avatar sm" aria-hidden="true">J</div>') +
      '<div class="col"><div class="bubble">' + (m.role === "user" ? esc(m.content).replace(/\n/g, "<br>") : md(m.content)) + "</div>" +
      '<div class="time"><span class="sr">' + (m.role === "user" ? "You" : "Jibz") + ", </span>" + fmtTime(m.at) + "</div></div>";
    return row;
  }

  function renderChips(options) {
    var wrap = document.createElement("div");
    wrap.className = "chips";
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", "Suggested replies");
    options.forEach(function (o) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "chip"; b.textContent = o;
      b.addEventListener("click", function () { send(o); });
      wrap.appendChild(b);
    });
    return wrap;
  }

  function renderAll() {
    log.innerHTML = "";
    log.appendChild(renderMessage({ role: "assistant", content: WELCOME, at: state.messages[0] ? state.messages[0].at : Date.now() }));
    state.messages.forEach(function (m) { log.appendChild(renderMessage(m)); });
    var last = state.messages[state.messages.length - 1];
    if (!state.messages.length) log.appendChild(renderChips(STARTERS));
    else if (last && last.options && last.options.length) log.appendChild(renderChips(last.options));
    scrollDown();
  }

  function append(m) {
    state.messages.push(m);
    if (state.messages.length > 120) state.messages = state.messages.slice(-120);
    save();
    var chips = log.querySelector(".chips:last-child");
    if (chips) chips.remove();
    log.appendChild(renderMessage(m));
    if (m.options && m.options.length) log.appendChild(renderChips(m.options));
    scrollDown();
  }

  function scrollDown() { requestAnimationFrame(function () { log.scrollTop = log.scrollHeight; }); }

  var typingEl;
  function setTyping(on) {
    if (on && !typingEl) {
      typingEl = document.createElement("div");
      typingEl.className = "row bot";
      typingEl.innerHTML = '<div class="avatar sm" aria-hidden="true">J</div><div class="bubble typing" aria-label="Jibz is typing"><i></i><i></i><i></i></div>';
      log.appendChild(typingEl); scrollDown();
    } else if (!on && typingEl) { typingEl.remove(); typingEl = null; }
  }

  function setOnline(ok) {
    statusDot.className = "dot" + (ok ? "" : " off");
    statusText.textContent = ok ? "Trine Logistics AI Assistant" : "Limited availability — leave a message";
  }

  function toast(msg, retry) {
    toastBox.innerHTML = "";
    var t = document.createElement("div");
    t.className = "toast"; t.setAttribute("role", "alert");
    t.innerHTML = svg("alert", 16) + "<span>" + esc(msg) + "</span>";
    if (retry) {
      var b = document.createElement("button"); b.type = "button"; b.textContent = "Retry";
      b.addEventListener("click", function () { toastBox.innerHTML = ""; retry(); });
      t.appendChild(b);
    }
    toastBox.appendChild(t);
  }

  // ───────────── fallback form (AI unavailable) ─────────────
  function renderFallbackForm(m) {
    var f = document.createElement("form");
    f.className = "form";
    f.noValidate = true;
    if (m.submitted) {
      f.innerHTML = '<div class="card" style="margin:0">' + svg("check", 16) + " Message sent<b>" + esc(m.submitted) + "</b>Our team will contact you soon.</div>";
      return f;
    }
    f.innerHTML =
      '<strong style="font-size:14px">Leave your details for our team</strong>' +
      '<input name="full_name" autocomplete="name" placeholder="Full name *" aria-label="Full name" required maxlength="120">' +
      '<input name="email" type="email" autocomplete="email" placeholder="Email" aria-label="Email" maxlength="200">' +
      '<input name="phone" type="tel" autocomplete="tel" placeholder="Phone / WhatsApp" aria-label="Phone or WhatsApp" maxlength="30">' +
      '<input name="company" autocomplete="organization" placeholder="Company" aria-label="Company" maxlength="160">' +
      '<textarea name="message" placeholder="What would you like to ship? *" aria-label="Message" required maxlength="3000"></textarea>' +
      '<input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">' +
      '<label class="c"><input type="checkbox" name="consent" required> I agree to ' + esc(COMPANY) + " storing these details and contacting me about this enquiry.</label>" +
      '<button class="btn" type="submit">Send to the team</button>' +
      '<div class="links"><a href="tel:' + CONTACT.tel + '">Call ' + CONTACT.phone + '</a><a href="' + CONTACT.wa + '" target="_blank" rel="noopener noreferrer">WhatsApp</a><a href="mailto:' + CONTACT.email + '">Email</a></div>';
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var field = function (n) { return f.querySelector('[name="' + n + '"]'); };
      var val = function (n) { return field(n).value.trim(); };
      var d = {
        region: REGION, conversationId: state.conversationId || undefined,
        full_name: val("full_name"), email: val("email"), phone: val("phone"),
        company: val("company"), message: val("message"), consent: field("consent").checked, website: field("website").value,
      };
      if (d.full_name.length < 2 || (!d.email && !d.phone) || d.message.length < 5 || !d.consent) {
        toast("Please add your name, an email or phone number, a short message, and tick the consent box.");
        return;
      }
      var btn = f.querySelector("button[type=submit]");
      btn.disabled = true; btn.textContent = "Sending…";
      post("/api/fallback-enquiry", d).then(function (r) {
        if (r.submitted && r.reference) {
          m.submitted = r.reference; save();
          f.replaceWith(renderFallbackForm(m));
        } else throw new Error(r.error || "failed");
      }).catch(function (err) {
        btn.disabled = false; btn.textContent = "Send to the team";
        toast((err && err.message && err.message !== "failed" ? err.message : "We couldn't send your message.") + " Please call, WhatsApp or email us using the links below.");
      });
    });
    return f;
  }

  // ───────────── networking ─────────────
  function post(path, body) {
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = ctrl && setTimeout(function () { ctrl.abort(); }, 125000);
    return fetch(API + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined,
      credentials: "omit",
    }).then(function (res) {
      clearTimeout(timer);
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok && !data.fallback) { var err = new Error(data.error || "Request failed (" + res.status + ")"); err.status = res.status; throw err; }
        return data;
      });
    }, function (e) { clearTimeout(timer); throw e; });
  }

  function send(text) {
    text = String(text || "").trim().slice(0, MAX_CHARS);
    if (!text || busy) return;
    toastBox.innerHTML = "";
    append({ role: "user", content: text, at: Date.now() });
    input.value = ""; autosize();
    request(text);
  }

  function request(text) {
    busy = true; sendBtn.disabled = true; setTyping(true);
    var history = state.messages.filter(function (m) { return (m.role === "user" || m.role === "assistant") && !m.kind; })
      .slice(-21, -1).map(function (m) { return { role: m.role, content: String(m.content).slice(0, 4000) }; });
    post("/api/chat", { conversationId: state.conversationId || undefined, message: text, region: REGION, pageUrl: location.href.slice(0, 500), history: history })
      .then(function (r) {
        setTyping(false);
        if (r.conversationId) state.conversationId = r.conversationId;
        append({ role: "assistant", content: r.reply || "", options: r.options || [], at: Date.now() });
        if (r.enquiry && r.enquiry.reference) append({ kind: "ref", reference: r.enquiry.reference, at: Date.now() });
        setOnline(!r.fallback);
        if (r.fallback && !state.messages.some(function (m) { return m.kind === "form" && !m.submitted; })) append({ kind: "form", at: Date.now() });
      })
      .catch(function (e) {
        setTyping(false);
        if (e && e.status === 429) { toast(e.message); return; }
        if (e && e.status === 400) { toast(e.message); return; }
        setOnline(false);
        toast("Jibz couldn't be reached. Check your connection and try again.", function () { request(text); });
        if (!state.messages.some(function (m) { return m.kind === "form"; })) append({ kind: "form", at: Date.now() });
      })
      .then(function () { busy = false; sendBtn.disabled = !input.value.trim(); });
  }

  function newConversation() {
    if (busy) return;
    if (state.messages.length && !confirm("Start a new conversation? The current chat will be cleared from this window.")) return;
    state.conversationId = null; state.messages = []; save();
    toastBox.innerHTML = ""; setOnline(true); renderAll(); input.focus();
  }

  // ───────────── open / close ─────────────
  var waBtn = null, waOriginalBottom = "", waOriginalDisplay = "";
  function adjustWhatsApp() {
    // Keep the site's existing WhatsApp button visible by stacking it above Jibz instead of overlapping.
    var links = document.querySelectorAll('a[href*="wa.me"]');
    for (var i = 0; i < links.length; i++) {
      if (getComputedStyle(links[i]).position === "fixed") { waBtn = links[i]; break; }
    }
    if (!waBtn) return;
    waOriginalBottom = waBtn.style.bottom; waOriginalDisplay = waBtn.style.display;
    var place = function () { waBtn.style.bottom = (window.innerWidth <= 640 ? 92 : 104) + "px"; };
    place(); window.addEventListener("resize", place);
  }
  function hideWhatsAppOnMobile(hide) {
    if (!waBtn) return;
    waBtn.style.display = hide && window.innerWidth <= 640 ? "none" : waOriginalDisplay;
  }

  function setOpen(open) {
    state.open = open; save();
    if (teaser) { teaser.remove(); teaser = null; }
    if (open) {
      if (!panel) buildPanel();
      panel.style.display = "flex";
      launcher.setAttribute("aria-expanded", "true");
      launcher.setAttribute("aria-label", "Close chat with Jibz");
      launcher.innerHTML = svg("close", 24);
      launcher.style.display = window.innerWidth <= 640 ? "none" : "flex";
      hideWhatsAppOnMobile(true);
      scrollDown();
      setTimeout(function () { input.focus(); }, 50);
    } else {
      if (panel) panel.style.display = "none";
      launcher.style.display = "flex";
      launcher.setAttribute("aria-expanded", "false");
      launcher.setAttribute("aria-label", "Open chat with Jibz, Trine Logistics AI assistant");
      launcher.innerHTML = svg("chat", 26) + '<span class="badge" aria-hidden="true">J</span>';
      hideWhatsAppOnMobile(false);
      launcher.focus();
    }
  }
  launcher.addEventListener("click", function () { setOpen(!state.open); });

  function showTeaser() {
    if (state.teaserShown || state.open || state.messages.length) return;
    state.teaserShown = true; save();
    teaser = document.createElement("div");
    teaser.className = "teaser";
    teaser.setAttribute("role", "status");
    teaser.innerHTML = "Hi, I'm <strong>Jibz</strong>! Need help shipping dangerous goods or a quote?" + '<button type="button" aria-label="Dismiss">×</button>';
    teaser.querySelector("button").addEventListener("click", function (e) { e.stopPropagation(); teaser.remove(); teaser = null; });
    teaser.addEventListener("click", function () { setOpen(true); });
    root.appendChild(teaser);
    setTimeout(function () { if (teaser) { teaser.remove(); teaser = null; } }, 12000);
  }

  function init() {
    document.body.appendChild(host);
    adjustWhatsApp();
    if (state.open) setOpen(true);
    setTimeout(showTeaser, 6000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
