-- Bun encoded pre-serialized JSON parameters as strings if PostgreSQL inferred
-- jsonb directly. Repair import reviews saved by that version before serving them.
UPDATE royalty.import_file
SET review = (review #>> '{}')::jsonb
WHERE jsonb_typeof(review) = 'string' AND (review #>> '{}') IS JSON OBJECT;

UPDATE royalty.yt_connection
SET capabilities = (capabilities #>> '{}')::jsonb
WHERE jsonb_typeof(capabilities) = 'string' AND (capabilities #>> '{}') IS JSON OBJECT;
