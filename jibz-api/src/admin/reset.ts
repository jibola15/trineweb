import { createHmac, timingSafeEqual } from "node:crypto";
import { waitUntil } from "@vercel/functions";
import { and, eq, sql } from "drizzle-orm";
import { audit } from "../audit.js";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { adminUsers } from "../db/schema.js";
import { sendEmail } from "../email/send.js";
import { HttpError } from "../http.js";
import { hashPassword } from "./password.js";
import { endSessions } from "./session.js";

const MINUTES = 30;

/** Signed over the current password hash, so a link stops working once it is used or the password changes any other way. */
function sign(userId: string, expires: string, passwordHash: string): string {
  if (!config.cronSecret) throw new HttpError(503, "Password reset is not set up. Please contact an administrator.");
  return createHmac("sha256", config.cronSecret).update(["admin-password-reset", userId, expires, passwordHash].join("|")).digest("base64url");
}

async function emailLink(email: string): Promise<void> {
  const db = await getDb();
  const [user] = await db.select().from(adminUsers).where(and(sql`lower(${adminUsers.email}) = ${email.toLowerCase()}`, eq(adminUsers.isActive, true)));
  if (!user) return;
  const expires = String(Date.now() + MINUTES * 60_000);
  const link = `${config.adminUrl}#/reset-password?token=${user.id}.${expires}.${sign(user.id, expires, user.passwordHash)}`;
  const intro = "We received a request to reset your password for the Trine Logistics shipment dashboard.";
  const outro = `This link works once and expires in ${MINUTES} minutes. If you did not ask for it, ignore this email and your password will stay the same.`;
  // Sent directly, not through email_notifications: a stored copy would contain a working link.
  const sent = await sendEmail({
    to: [user.email], from: config.trackingEmailFrom, subject: "Reset your Trine Logistics admin password",
    text: `${intro}\n\nChoose a new password:\n${link}\n\n${outro}`,
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#333;max-width:520px"><p>${intro}</p><p><a href="${link}" style="display:inline-block;background:#146ef5;color:#fff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Choose a new password</a></p><p>${outro}</p></div>`,
  });
  if (sent.ok) await audit(user.email, "admin.password_reset_requested", "admin_user", user.id);
  else console.error("[admin/reset] email failed:", sent.error);
}

/** Runs after the response is sent, so neither the reply nor its timing reveals which emails have an account. */
export function requestReset(email: string): void {
  if (!config.cronSecret) throw new HttpError(503, "Password reset is not set up. Please contact an administrator.");
  waitUntil(emailLink(email).catch((e) => console.error("[admin/reset]", e)));
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const invalid = new HttpError(400, "This link has expired or has already been used. Please request a new one.");
  const m = /^([0-9a-f-]{36})\.(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m || Number(m[2]) < Date.now()) throw invalid;
  const db = await getDb();
  const [user] = await db.select().from(adminUsers).where(and(eq(adminUsers.id, m[1]!), eq(adminUsers.isActive, true)));
  if (!user || !timingSafeEqual(Buffer.from(sign(user.id, m[2]!, user.passwordHash)), Buffer.from(m[3]!))) throw invalid;
  // Matching the old hash again means two simultaneous uses of one link cannot both succeed.
  const [done] = await db.update(adminUsers).set({ passwordHash: await hashPassword(password), updatedAt: new Date() })
    .where(and(eq(adminUsers.id, user.id), eq(adminUsers.passwordHash, user.passwordHash))).returning({ id: adminUsers.id });
  if (!done) throw invalid;
  await endSessions(user.id);
  await audit(user.email, "admin.password_reset", "admin_user", user.id);
}
