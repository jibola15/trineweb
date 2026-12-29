// Vercel build: puts the website (parent folder) and the admin dashboard (public/) into dist/, next to the API in api/.
// Only the pages, images and script folders below are published; nothing else in the repository is.
import { cpSync, existsSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const api = fileURLToPath(new URL("..", import.meta.url));
const site = fileURLToPath(new URL("../..", import.meta.url));
const out = `${api}dist/`;

if (!existsSync(`${site}nigeria.html`)) throw new Error("Website files not found. Deploy the whole repository with Root Directory set to jibz-api.");
rmSync(out, { recursive: true, force: true });
cpSync(`${api}public`, out, { recursive: true });
const files = readdirSync(site, { withFileTypes: true }).filter((f) => f.isFile() && /\.(html|jpe?g|png|svg|webp|ico|txt|xml)$/i.test(f.name)).map((f) => f.name);
for (const name of [...files, "jibz", "tracking"]) cpSync(site + name, out + name, { recursive: true });
console.log(`Built ${files.length} website files, jibz/, tracking/ and admin/ into dist/`);
