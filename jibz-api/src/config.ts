const env = process.env;

const int = (v: string | undefined, d: number) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : d;
};
const list = (v: string | undefined) =>
  (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export type Region = "ng" | "uk";
export type Team = "sales" | "dg" | "freight" | "technical" | "general";

export const config = {
  get aiProvider() { return (env.AI_PROVIDER ?? "gemini").toLowerCase(); },
  get geminiApiKey() { return env.GEMINI_API_KEY ?? ""; },
  get geminiModel() { return env.GEMINI_MODEL || "gemini-3.8-flash"; },
  get geminiFallbackModels() { return list(env.GEMINI_FALLBACK_MODELS ?? "gemini-3.6-flash,gemini-3.5-flash-lite"); },
  get aiTimeoutMs() { return int(env.AI_TIMEOUT_MS, 25_000); },
  get dailyAiLimit() { return int(env.DAILY_AI_REQUEST_LIMIT, 1000); },
  get maxMessagesPerConversation() { return int(env.MAX_MESSAGES_PER_CONVERSATION, 60); },
  get rateLimitPerMinute() { return int(env.RATE_LIMIT_PER_MINUTE, 12); },
  get maxMessageChars() { return int(env.MAX_MESSAGE_CHARS, 2000); },
  get fallbackMessage() {
    return env.AI_FALLBACK_MESSAGE ||
      "Jibz is temporarily unavailable. Please leave your details below and our team will contact you, or call/WhatsApp us directly.";
  },
  get databaseUrl() { return env.DATABASE_URL ?? ""; },
  get resendApiKey() { return env.RESEND_API_KEY ?? ""; },
  get emailFrom() { return env.EMAIL_FROM || "Jibz – Trine Logistics <jibz@trinelogistics.com>"; },
  get airVolumetricDivisor() { return int(env.AIR_VOLUMETRIC_DIVISOR, 6000); },
  get allowedOrigins() { return list(env.ALLOWED_ORIGINS); },
  get cronSecret() { return env.CRON_SECRET ?? ""; },
  get ipHashSalt() { return env.IP_HASH_SALT ?? "jibz"; },

  // ── Shipment tracking ──
  get isProduction() { return env.VERCEL_ENV === "production"; },
  /** Provider for airlines set to "default". Anything unrecognised means manual updates only. */
  get trackingProvider() { return (env.TRACKING_PROVIDER ?? "manual").trim().toLowerCase(); },
  get track17ApiKey() { return env.TRACK17_API_KEY ?? ""; },
  get cargoaiApiKey() { return env.CARGOAI_API_KEY ?? ""; },
  /** Simulated airline data for development. Always off in production. */
  get trackingMock() { return env.TRACKING_MOCK === "true" && !this.isProduction; },
  /** Public URL of this API, used for provider callbacks. */
  get publicApiUrl() {
    const url = env.PUBLIC_API_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
    return url.replace(/\/+$/, "");
  },
  get trackingPageUrl() { return env.TRACKING_PAGE_URL || "https://trinelogistics.com/track-shipment"; },
  /** Dashboard address used in password reset emails. Fixed, never taken from the request, so a forged Host header cannot redirect the link. */
  get adminUrl() { return env.ADMIN_URL || "https://trinelogistics.com/admin"; },
  get trackingEmailFrom() { return env.TRACKING_EMAIL_FROM || this.emailFrom; },
  get trackRateLimitPerMinute() { return int(env.TRACK_RATE_LIMIT_PER_MINUTE, 15); },
  get syncIntervalMinutes() { return int(env.SYNC_INTERVAL_MINUTES, 180); },
  recipients(team: Team): string[] {
    const key = { sales: "NOTIFY_SALES", dg: "NOTIFY_DG", freight: "NOTIFY_FREIGHT", technical: "NOTIFY_TECHNICAL", general: "NOTIFY_GENERAL" }[team];
    const r = list(env[key]);
    return r.length ? r : list(env.NOTIFY_DEFAULT).length ? list(env.NOTIFY_DEFAULT) : ["info@trinelogistics.com"];
  },
};

export const REGION_INFO: Record<Region, { company: string; phone: string; whatsapp: string; email: string; address: string; hours: string; timezone: string }> = {
  ng: {
    company: "Trine Logistics Nigeria Limited",
    phone: "+234 803 355 9740",
    whatsapp: "https://wa.me/2348033559740",
    email: "info@trinelogistics.com",
    address: "SAHCO Complex, Murtala Mohammed Airport, Ikeja, Lagos State, Nigeria",
    hours: "Mon–Fri 8:00 AM – 6:00 PM (WAT)",
    timezone: "Africa/Lagos",
  },
  uk: {
    company: "Trine Logistics UK",
    phone: "+44 7919 894 569",
    whatsapp: "https://wa.me/447846610417",
    email: "info@trinelogistics.com",
    address: "West Sussex, RH15 8RZ, United Kingdom",
    hours: "Mon–Fri 8:00 AM – 6:00 PM (GMT); 24/7 emergency DG hotline",
    timezone: "Europe/London",
  },
};
