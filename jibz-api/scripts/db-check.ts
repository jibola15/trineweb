/** Lists the database tables and the regulatory register, to confirm migrations and seeding worked. */
import { neon } from "@neondatabase/serverless";

try { (process as unknown as { loadEnvFile: (p: string) => void }).loadEnvFile(".env"); } catch { /* optional */ }
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL is not set"); process.exit(1); }
const sql = neon(process.env.DATABASE_URL);
const tables = await sql.query("select table_name from information_schema.tables where table_schema = 'public' order by 1");
console.log(`${tables.length} tables: ${tables.map((r) => r.table_name).join(", ")}`);
const refs = await sql.query("select id, edition, status from regulatory_references order by id");
console.log("Regulatory references:", refs);
