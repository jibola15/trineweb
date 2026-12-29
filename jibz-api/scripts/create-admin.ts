/**
 * Creates the first dashboard administrator, or resets an existing user's password and access.
 *   npm run admin:create -- you@example.com "Your Name"
 * Prints a generated password once; it is not stored anywhere in readable form.
 */
import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { hashPassword } from "../src/admin/password.js";
import { endSessions } from "../src/admin/session.js";
import { getDb } from "../src/db/client.js";
import { adminUsers } from "../src/db/schema.js";

try { (process as unknown as { loadEnvFile: (p: string) => void }).loadEnvFile(".env"); } catch { /* optional */ }
const [email, name] = process.argv.slice(2);
if (!email?.includes("@") || !name) { console.error('Usage: npm run admin:create -- you@example.com "Your Name"'); process.exit(1); }
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL is not set"); process.exit(1); }

const password = randomBytes(15).toString("base64url");
const passwordHash = await hashPassword(password);
const db = await getDb();
const [existing] = await db.select({ id: adminUsers.id }).from(adminUsers).where(sql`lower(${adminUsers.email}) = ${email.toLowerCase()}`);
if (existing) {
  await db.update(adminUsers).set({ passwordHash, role: "admin", isActive: true, updatedAt: new Date() }).where(eq(adminUsers.id, existing.id));
  await endSessions(existing.id);
} else await db.insert(adminUsers).values({ email: email.toLowerCase(), name, role: "admin", passwordHash });
console.log(`Administrator ready.\n  Email:    ${email.toLowerCase()}\n  Password: ${password}\nSave this password now. It will not be shown again.`);
