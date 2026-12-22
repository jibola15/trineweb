import { fileURLToPath } from "node:url";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { config } from "../config.js";
import * as schema from "./schema.js";

export type DB = NeonHttpDatabase<typeof schema>;

let dbPromise: Promise<DB> | undefined;

/**
 * Neon (HTTP driver) when DATABASE_URL is set. Otherwise an in-process PGlite database for local
 * development and tests — PGlite is a dev dependency and is never loaded in production.
 */
export function getDb(): Promise<DB> {
  if (!dbPromise) {
    dbPromise = (async () => {
      if (config.databaseUrl) return drizzleNeon(neon(config.databaseUrl), { schema });
      if (process.env.VERCEL) throw new Error("DATABASE_URL is not configured");
      const { PGlite } = await import("@electric-sql/pglite");
      const { drizzle } = await import("drizzle-orm/pglite");
      const { migrate } = await import("drizzle-orm/pglite/migrator");
      const db = drizzle(new PGlite(process.env.PGLITE_DIR || undefined), { schema });
      await migrate(db, { migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)) });
      return db as unknown as DB;
    })();
    dbPromise.catch(() => { dbPromise = undefined; });
  }
  return dbPromise;
}

/** For tests: drop the cached connection so the next getDb() starts fresh. */
export function resetDbForTests() { dbPromise = undefined; }
