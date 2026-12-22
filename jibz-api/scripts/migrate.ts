/** Applies drizzle/ migrations to the Neon database in DATABASE_URL. Safe to re-run. */
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";

try { (process as unknown as { loadEnvFile: (p: string) => void }).loadEnvFile(".env"); } catch { /* optional */ }
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL is not set"); process.exit(1); }
await migrate(drizzle(neon(process.env.DATABASE_URL)), { migrationsFolder: "drizzle" });
console.log("Migrations applied.");
