/**
 * Local development: serves the existing website (parent folder) and the Jibz API on one origin.
 *   npm run dev            → http://localhost:3000/Nigeria.html
 * Uses PGlite (in-memory Postgres) unless DATABASE_URL is set; AI_PROVIDER=mock works without a Gemini key.
 */
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

try { (process as unknown as { loadEnvFile: (p: string) => void }).loadEnvFile(".env"); } catch { /* optional */ }

const SITE = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const PORT = Number(process.env.PORT ?? 3000);
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp", ".ico": "image/x-icon" };
const ROUTES: Record<string, () => Promise<Record<string, unknown>>> = {
  "/api/chat": () => import("../api/chat.js"),
  "/api/fallback-enquiry": () => import("../api/fallback-enquiry.js"),
  "/api/health": () => import("../api/health.js"),
  "/api/cron/retry-emails": () => import("../api/cron/retry-emails.js"),
};

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  try {
    const route = ROUTES[url.pathname];
    if (route) {
      const mod = await route();
      const handler = mod[req.method ?? "GET"] as ((r: Request) => Promise<Response> | Response) | undefined;
      if (!handler) { res.writeHead(405).end(); return; }
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
      headers.set("x-forwarded-for", req.socket.remoteAddress ?? "127.0.0.1");
      const request = new Request(url, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
      const response = await handler(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    // Static files — the jibz-api folder itself is never served.
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, "");
    if (!path || path === ".") path = "nigeria.html";
    const file = resolve(join(SITE, path));
    if (!file.startsWith(SITE) || file.startsWith(join(SITE, "jibz-api"))) { res.writeHead(404).end("Not found"); return; }
    if (!(await stat(file).catch(() => null))?.isFile()) { res.writeHead(404).end("Not found"); return; }
    res.writeHead(200, { "Content-Type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream", "Cache-Control": "no-store" });
    res.end(await readFile(file));
  } catch (e) {
    console.error(e);
    res.writeHead(500).end("Server error");
  }
}).listen(PORT, () => console.log(`Jibz dev server: http://localhost:${PORT}/nigeria.html  (AI: ${process.env.AI_PROVIDER ?? "gemini"}, DB: ${process.env.DATABASE_URL ? "Neon" : "PGlite in-memory"})`));
