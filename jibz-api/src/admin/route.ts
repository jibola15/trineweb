import type { z } from "zod";
import { HttpError, readJson } from "../http.js";
import type { AdminUser, Role } from "./session.js";

export interface Context { req: Request; user: AdminUser; params: string[]; query: URLSearchParams }
export interface Route {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** ":id" segments match a UUID and arrive in ctx.params in order. */
  path: string;
  role: Role;
  handle(ctx: Context): Promise<unknown>;
}

const label = (path: PropertyKey[]) => path.map(String).join(".").replace(/([A-Z])/g, " $1").toLowerCase();

export function validate<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const issue = r.error.issues[0]!;
  throw new HttpError(400, issue.path.length ? `${label(issue.path)}: ${issue.message}` : issue.message);
}

export const body = async <T extends z.ZodType>(req: Request, schema: T) => validate(schema, await readJson(req));
