import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { adminSessions, adminUsers, type adminRole } from "../db/schema.js";
import { hashPassword, verifyPassword } from "./password.js";

export type Role = (typeof adminRole.enumValues)[number];
export interface AdminUser { id: string; email: string; name: string; role: Role }

const COOKIE = "trine_admin";
const HOURS = 12;
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
const secure = () => (process.env.VERCEL ? "; Secure" : "");

const RANK: Record<Role, number> = { viewer: 0, staff: 1, admin: 2 };
export const hasRole = (user: AdminUser, needed: Role) => RANK[user.role] >= RANK[needed];

let dummyHash: Promise<string> | undefined;

export async function signIn(email: string, password: string): Promise<{ user: AdminUser; cookie: string } | null> {
  const db = await getDb();
  const [row] = await db.select().from(adminUsers).where(and(sql`lower(${adminUsers.email}) = ${email.toLowerCase()}`, eq(adminUsers.isActive, true)));
  // Always do the hashing work, so response time does not reveal which emails exist.
  const ok = await verifyPassword(password, row?.passwordHash ?? (await (dummyHash ??= hashPassword(randomBytes(12).toString("hex")))));
  if (!row || !ok) return null;
  const token = randomBytes(32).toString("base64url");
  await db.delete(adminSessions).where(lt(adminSessions.expiresAt, new Date()));
  await db.insert(adminSessions).values({ tokenHash: hashToken(token), userId: row.id, expiresAt: new Date(Date.now() + HOURS * 3_600_000) });
  await db.update(adminUsers).set({ lastLoginAt: new Date() }).where(eq(adminUsers.id, row.id));
  return {
    user: { id: row.id, email: row.email, name: row.name, role: row.role },
    cookie: `${COOKIE}=${token}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${HOURS * 3600}${secure()}`,
  };
}

const readToken = (req: Request) => new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,})`).exec(req.headers.get("cookie") ?? "")?.[1];

export async function currentUser(req: Request): Promise<AdminUser | null> {
  const token = readToken(req);
  if (!token) return null;
  const db = await getDb();
  const [row] = await db.select({ id: adminUsers.id, email: adminUsers.email, name: adminUsers.name, role: adminUsers.role })
    .from(adminSessions).innerJoin(adminUsers, eq(adminUsers.id, adminSessions.userId))
    .where(and(eq(adminSessions.tokenHash, hashToken(token)), gt(adminSessions.expiresAt, new Date()), eq(adminUsers.isActive, true)));
  return row ?? null;
}

export async function signOut(req: Request): Promise<string> {
  const token = readToken(req);
  if (token) { const db = await getDb(); await db.delete(adminSessions).where(eq(adminSessions.tokenHash, hashToken(token))); }
  return `${COOKIE}=; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=0${secure()}`;
}

/** Used after a password change or deactivation. */
export async function endSessions(userId: string): Promise<void> {
  const db = await getDb();
  await db.delete(adminSessions).where(eq(adminSessions.userId, userId));
}
