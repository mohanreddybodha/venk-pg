import { neon, Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { drizzle as drizzlePool } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";
import { requireEnv } from "@/lib/env";

let cachedDb: ReturnType<typeof drizzle<typeof schema>> | null = null;
let cachedPool: Pool | null = null;

/**
 * Lazily initialized serverless Neon Postgres client (HTTP driver) for fast reads.
 * Safe to import during `next build` without requiring DATABASE_URL at build time.
 */
export function getDb() {
  if (cachedDb) return cachedDb;
  const sql = neon(requireEnv("DATABASE_URL"));
  cachedDb = drizzle(sql, { schema });
  return cachedDb;
}

/**
 * Serverless WebSocket Pool client for interactive transactions (`FOR UPDATE` row locks).
 * Used on race-sensitive writes (accept bed, room shrink/delete, submit).
 */
export function getPoolDb() {
  if (!cachedPool) {
    cachedPool = new Pool({ connectionString: requireEnv("DATABASE_URL") });
  }
  return drizzlePool(cachedPool, { schema });
}
