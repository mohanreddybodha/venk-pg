-- Trigram GIN indexes for fast scoped ILIKE search on tenant names and room numbers.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_stays_full_name_trgm
  ON tenant_stays USING gin (full_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_rooms_number_trgm
  ON rooms USING gin (room_number gin_trgm_ops);
