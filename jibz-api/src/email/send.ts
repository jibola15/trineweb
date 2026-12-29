import { config } from "../config.js";

export interface OutgoingEmail { to: string[]; subject: string; html: string; text: string; replyTo?: string; from?: string }
export type SendResult = { ok: true; id: string } | { ok: false; error: string; retryable: boolean };

/** Sends through Resend's REST API. One retry on transient failure; callers persist failures for the cron retry. */
export async function sendEmail(msg: OutgoingEmail): Promise<SendResult> {
  if (!config.resendApiKey) return { ok: false, error: "RESEND_API_KEY not configured", retryable: true };
  let last: SendResult = { ok: false, error: "not attempted", retryable: true };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${config.resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: msg.from ?? config.emailFrom, to: msg.to, subject: msg.subject, html: msg.html, text: msg.text, ...(msg.replyTo ? { reply_to: msg.replyTo } : {}) }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (res.ok && body.id) return { ok: true, id: body.id };
      last = { ok: false, error: `Resend ${res.status}: ${body.message ?? "unknown error"}`, retryable: res.status === 429 || res.status >= 500 };
      if (!last.retryable) return last;
    } catch (e) {
      last = { ok: false, error: `Resend request failed: ${(e as Error).message}`, retryable: true };
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  return last;
}
