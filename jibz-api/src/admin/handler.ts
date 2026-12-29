import { z } from "zod";
import { audit } from "../audit.js";
import { clientIp, HttpError, readJson } from "../http.js";
import { checkRateLimit, hashIp } from "../ratelimit.js";
import { validate, type Route } from "./route.js";
import { airlineRoutes } from "./routes/airlines.js";
import { settingsRoutes } from "./routes/settings.js";
import { shipmentRoutes } from "./routes/shipments.js";
import { userRoutes } from "./routes/users.js";
import { currentUser, hasRole, signIn, signOut } from "./session.js";

const ROUTES: Route[] = [...shipmentRoutes, ...airlineRoutes, ...userRoutes, ...settingsRoutes];
const UUID = "([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})";
const compiled = ROUTES.map((r) => ({ ...r, re: new RegExp(`^${r.path.replace(/:id/g, UUID)}$`, "i") }));

const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } });

/** The dashboard is served from the same origin as this API; no other site may call it (no CORS headers are ever sent). */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.method === "GET";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  try { return new URL(origin).host === host; } catch { return false; }
}

const Login = z.object({ email: z.string().trim().max(200), password: z.string().min(1).max(200) });

async function login(req: Request): Promise<Response> {
  const { email, password } = validate(Login, await readJson(req, 4_000));
  const window = 15 * 60_000;
  const limits = await Promise.all([
    checkRateLimit(`login-ip:${hashIp(clientIp(req))}`, 20, window),
    checkRateLimit(`login-user:${hashIp(email.toLowerCase())}`, 10, window),
  ]);
  if (limits.some((l) => !l.allowed)) return reply({ error: "Too many sign-in attempts. Please wait 15 minutes." }, 429, { "Retry-After": "900" });
  const result = await signIn(email, password);
  if (!result) return reply({ error: "Incorrect email or password" }, 401);
  await audit(result.user.email, "admin.signed_in", "admin_user", result.user.id);
  return reply({ user: result.user }, 200, { "Set-Cookie": result.cookie });
}

/** All /api/admin/* requests. Everything except /login requires a session with a sufficient role. */
export async function handleAdmin(req: Request): Promise<Response> {
  try {
    const url = new URL(req.url);
    // On Vercel the rewrite in vercel.json passes the sub-path as a query parameter.
    const path = `/${(url.searchParams.get("__path") ?? url.pathname.replace(/^\/api\/admin/, "")).replace(/^\/+|\/+$/g, "")}`;
    url.searchParams.delete("__path");
    if (!sameOrigin(req)) return reply({ error: "Origin not allowed" }, 403);
    if (path === "/login" && req.method === "POST") return await login(req);
    if (path === "/logout" && req.method === "POST") return reply({ ok: true }, 200, { "Set-Cookie": await signOut(req) });

    const user = await currentUser(req);
    if (!user) return reply({ error: "Please sign in" }, 401);
    if (path === "/me" && req.method === "GET") return reply({ user });

    for (const r of compiled) {
      const m = r.method === req.method ? r.re.exec(path) : null;
      if (!m) continue;
      if (!hasRole(user, r.role)) return reply({ error: "You do not have permission to do this" }, 403);
      return reply(await r.handle({ req, user, params: m.slice(1), query: url.searchParams }));
    }
    return reply({ error: "Not found" }, 404);
  } catch (e) {
    if (e instanceof HttpError) return reply({ error: e.message }, e.status);
    console.error("[api/admin]", e);
    return reply({ error: "Something went wrong. Please try again." }, 500);
  }
}
