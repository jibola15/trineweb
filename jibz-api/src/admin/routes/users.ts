import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { audit } from "../../audit.js";
import { getDb } from "../../db/client.js";
import { adminRole, adminUsers } from "../../db/schema.js";
import { HttpError } from "../../http.js";
import { hashPassword } from "../password.js";
import { body, type Route } from "../route.js";
import { endSessions } from "../session.js";

export const Password = z.string().min(12, "Use at least 12 characters").max(200);
const NewUser = z.object({ name: z.string().trim().min(2).max(120), email: z.string().trim().toLowerCase().pipe(z.email()), role: z.enum(adminRole.enumValues), password: Password });
const EditUser = z.object({ name: z.string().trim().min(2).max(120), role: z.enum(adminRole.enumValues), isActive: z.boolean(), password: Password.optional() });

const columns = { id: adminUsers.id, name: adminUsers.name, email: adminUsers.email, role: adminUsers.role, isActive: adminUsers.isActive, lastLoginAt: adminUsers.lastLoginAt };

export const userRoutes: Route[] = [
  {
    method: "GET", path: "/users", role: "admin",
    handle: async () => { const db = await getDb(); return { users: await db.select(columns).from(adminUsers).orderBy(asc(adminUsers.name)) }; },
  },
  {
    method: "POST", path: "/users", role: "admin",
    handle: async ({ req, user }) => {
      const { password, ...input } = await body(req, NewUser);
      const db = await getDb();
      const [taken] = await db.select({ id: adminUsers.id }).from(adminUsers).where(sql`lower(${adminUsers.email}) = ${input.email}`);
      if (taken) throw new HttpError(409, "A user with this email already exists");
      const [row] = await db.insert(adminUsers).values({ ...input, passwordHash: await hashPassword(password) }).returning(columns);
      await audit(user.email, "user.created", "admin_user", row!.id, input);
      return { user: row };
    },
  },
  {
    method: "PUT", path: "/users/:id", role: "admin",
    handle: async ({ req, user, params }) => {
      const { password, ...input } = await body(req, EditUser);
      // Guarantees there is always at least one working administrator.
      if (params[0] === user.id && (input.role !== "admin" || !input.isActive)) throw new HttpError(400, "You cannot remove your own administrator access");
      const db = await getDb();
      const [row] = await db.update(adminUsers).set({ ...input, ...(password ? { passwordHash: await hashPassword(password) } : {}), updatedAt: new Date() })
        .where(eq(adminUsers.id, params[0]!)).returning(columns);
      if (!row) throw new HttpError(404, "User not found");
      if (password || !input.isActive) await endSessions(row.id);
      await audit(user.email, "user.updated", "admin_user", row.id, { ...input, passwordChanged: Boolean(password) });
      return { user: row };
    },
  },
];
