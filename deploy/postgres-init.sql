-- Runs once, on an empty Postgres data directory (docker-entrypoint-initdb.d).
-- The current schema stores embeddings as double precision[] and does not
-- require pgvector, so this is forward-looking and safe to skip on a managed
-- database without the extension.
CREATE EXTENSION IF NOT EXISTS vector;
