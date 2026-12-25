import fs from "node:fs";
import { neon } from "@neondatabase/serverless";

if (fs.existsSync(".env.local")) {
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match) {
      const key = match[1].trim();
      const val = match[2].trim().replace(/^"|"$/g, "");
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error("Missing DATABASE_URL / DATABASE_URL_UNPOOLED");
  process.exit(1);
}

const sql = neon(url);

await sql.query("CREATE EXTENSION IF NOT EXISTS pg_trgm");
await sql.query(
  "CREATE INDEX IF NOT EXISTS idx_stays_full_name_trgm ON tenant_stays USING gin (full_name gin_trgm_ops)",
);
await sql.query(
  "CREATE INDEX IF NOT EXISTS idx_rooms_number_trgm ON rooms USING gin (room_number gin_trgm_ops)",
);

const rows = await sql.query(
  "SELECT tablename, indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY tablename, indexname",
);
console.log(`GIN_INDEXES_OK (total public indexes: ${rows.length})`);
