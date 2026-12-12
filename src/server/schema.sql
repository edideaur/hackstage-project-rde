-- Quorum members' app schema.
-- Runs on Postgres 16 + pgvector (production) and on PGlite for the local demo.
-- Every personal table carries row-level security policies keyed on app.member_id.

CREATE TABLE IF NOT EXISTS society (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  full_name text NOT NULL,
  country text NOT NULL DEFAULT 'RO',
  rights_type text NOT NULL CHECK (rights_type IN ('authors', 'producers', 'performers', 'mixed')),
  collects text NOT NULL,
  represents text NOT NULL,
  website_url text,
  statute_url text,
  policy_url text,
  transparency_url text,
  proxy_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS member (
  id text PRIMARY KEY,
  phone text UNIQUE,
  name text,
  language text NOT NULL DEFAULT 'ro',
  consent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE member ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE member ADD COLUMN IF NOT EXISTS consent_version text;
-- EDI-66: the member UI can be Romanian, English or Hungarian.
ALTER TABLE member DROP CONSTRAINT IF EXISTS member_language_check;
ALTER TABLE member ADD CONSTRAINT member_language_check CHECK (language IN ('ro', 'en', 'hu'));

CREATE TABLE IF NOT EXISTS membership (
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  society_id text NOT NULL REFERENCES society(id) ON DELETE CASCADE,
  member_number text,
  status text NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'pending', 'verified', 'rejected')),
  proof_file text,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, society_id)
);

CREATE TABLE IF NOT EXISTS document (
  id text PRIMARY KEY,
  society_id text NOT NULL REFERENCES society(id) ON DELETE CASCADE,
  title text NOT NULL,
  type text NOT NULL CHECK (type IN ('statute', 'distribution_policy', 'transparency_report', 'agenda', 'other')),
  source_url text NOT NULL,
  file_path text,
  published_at date,
  sha256 text,
  retrieved_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chunk (
  id text PRIMARY KEY,
  document_id text NOT NULL REFERENCES document(id) ON DELETE CASCADE,
  page integer NOT NULL CHECK (page > 0),
  section text,
  text text NOT NULL,
  embedding double precision[]
);

CREATE INDEX IF NOT EXISTS chunk_document_idx ON chunk(document_id, page);

CREATE TABLE IF NOT EXISTS assembly (
  id text PRIMARY KEY,
  society_id text NOT NULL REFERENCES society(id) ON DELETE CASCADE,
  title text NOT NULL,
  date timestamptz NOT NULL,
  place text NOT NULL,
  proxy_deadline timestamptz,
  proposal_deadline timestamptz,
  status text NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'today', 'past', 'cancelled')),
  is_sample boolean NOT NULL DEFAULT false,
  source_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS assembly_date_idx ON assembly(date);

CREATE TABLE IF NOT EXISTS agenda_item (
  id text PRIMARY KEY,
  assembly_id text NOT NULL REFERENCES assembly(id) ON DELETE CASCADE,
  order_index integer NOT NULL,
  title text NOT NULL,
  source_document_id text REFERENCES document(id) ON DELETE SET NULL,
  summary_short text NOT NULL,
  summary_long text NOT NULL,
  impact_performer text,
  impact_songwriter text,
  impact_producer text,
  citations jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'needs_review', 'approved')),
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assembly_id, order_index)
);

CREATE INDEX IF NOT EXISTS agenda_item_assembly_idx ON agenda_item(assembly_id, order_index);

CREATE TABLE IF NOT EXISTS vote_intention (
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  agenda_item_id text NOT NULL REFERENCES agenda_item(id) ON DELETE CASCADE,
  choice text NOT NULL CHECK (choice IN ('for', 'against', 'abstain')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, agenda_item_id)
);

CREATE OR REPLACE VIEW agenda_intention_count AS
  SELECT agenda_item_id, choice, count(*)::integer AS total
  FROM vote_intention
  GROUP BY agenda_item_id, choice;

-- One row per member and agenda item they opened. There is no timestamp per
-- re-open: the first view is enough to count someone as informed, and keeping
-- only one row avoids building a reading history. No vote data is stored here.
CREATE TABLE IF NOT EXISTS agenda_view (
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  agenda_item_id text NOT NULL REFERENCES agenda_item(id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, agenda_item_id)
);

CREATE INDEX IF NOT EXISTS agenda_view_item_idx ON agenda_view(agenda_item_id);

CREATE TABLE IF NOT EXISTS proposal (
  id text PRIMARY KEY,
  society_id text NOT NULL REFERENCES society(id) ON DELETE CASCADE,
  title text NOT NULL,
  summary text NOT NULL,
  rationale text NOT NULL,
  sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('draft', 'open', 'closed', 'rejected')),
  proposer_id text REFERENCES member(id) ON DELETE SET NULL,
  threshold integer,
  threshold_note text,
  is_sample boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS proposal_status_idx ON proposal(status, created_at);

CREATE TABLE IF NOT EXISTS backing (
  proposal_id text NOT NULL REFERENCES proposal(id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  named boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (proposal_id, member_id)
);

CREATE OR REPLACE VIEW proposal_backing_count AS
  SELECT proposal_id, count(*)::integer AS total
  FROM backing
  GROUP BY proposal_id;

CREATE TABLE IF NOT EXISTS proxy_form (
  id text PRIMARY KEY,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  assembly_id text NOT NULL REFERENCES assembly(id) ON DELETE CASCADE,
  holder_name text NOT NULL,
  instructions jsonb NOT NULL DEFAULT '{}'::jsonb,
  prepared_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS proxy_form_member_assembly_idx
  ON proxy_form(member_id, assembly_id);

-- EDI-46: delivery tracking for a proxy the member prepares, signs and sends
-- themselves. This table never holds the signed proxy, a scan/photo, a CNP or
-- holder contact data. It keeps only the member/assembly link, the state and
-- timestamps, and the hash of a one-time holder confirmation token (never the
-- raw token). The row cascades from proxy_form (retention, account deletion)
-- and from member/assembly. expires_at follows the assembly/proxy deadline.
CREATE TABLE IF NOT EXISTS proxy_delivery (
  proxy_form_id text PRIMARY KEY REFERENCES proxy_form(id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  assembly_id text NOT NULL REFERENCES assembly(id) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'prepared'
    CHECK (state IN ('prepared', 'sent_by_member', 'holder_confirmed', 'expired')),
  prepared_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  confirmed_at timestamptz,
  expires_at timestamptz NOT NULL,
  token_hash text,
  token_created_at timestamptz,
  token_expires_at timestamptz,
  token_used_at timestamptz,
  confirmation_method text
    CHECK (confirmation_method IS NULL OR confirmation_method IN ('holder_token'))
);

CREATE UNIQUE INDEX IF NOT EXISTS proxy_delivery_member_assembly_idx
  ON proxy_delivery(member_id, assembly_id);

CREATE INDEX IF NOT EXISTS proxy_delivery_assembly_state_idx
  ON proxy_delivery(assembly_id, state);

CREATE INDEX IF NOT EXISTS proxy_delivery_token_idx
  ON proxy_delivery(token_hash) WHERE token_hash IS NOT NULL;

ALTER TABLE proxy_delivery ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS proxy_delivery_self ON proxy_delivery;
CREATE POLICY proxy_delivery_self ON proxy_delivery
  USING (member_id = current_setting('app.member_id', true))
  WITH CHECK (member_id = current_setting('app.member_id', true));

-- EDI-64: first-touch activation events for signed-in members. One row per
-- (member, kind, assembly) and no re-open rows, so this is a counter, not a
-- reading history. There is no IP, device, referrer or session identifier.
-- home_visit has no assembly; assembly_open and guide_print require one.
CREATE TABLE IF NOT EXISTS member_event (
  id text PRIMARY KEY,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  assembly_id text REFERENCES assembly(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('home_visit', 'assembly_open', 'guide_print')),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS member_event_once_idx
  ON member_event(member_id, kind, (COALESCE(assembly_id, '')));

CREATE INDEX IF NOT EXISTS member_event_kind_idx ON member_event(kind, assembly_id);

-- EDI-65: post-assembly feedback. One row per member and assembly; a second
-- submission updates it. member_id is never published: the admin view shows a
-- display name only when the member explicitly consents, otherwise "Anonim".
CREATE TABLE IF NOT EXISTS assembly_feedback (
  id text PRIMARY KEY,
  assembly_id text NOT NULL REFERENCES assembly(id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  helped text,
  blocker text NOT NULL DEFAULT 'niciunul'
    CHECK (blocker IN ('niciunul', 'timp', 'agenda', 'autentificare', 'procura', 'notificari', 'altceva')),
  blocked text,
  comment text,
  share_name boolean NOT NULL DEFAULT false,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (member_id, assembly_id)
);

CREATE INDEX IF NOT EXISTS assembly_feedback_assembly_idx
  ON assembly_feedback(assembly_id, submitted_at DESC);

-- audit_log is append-only. The server exposes no UPDATE or DELETE route, and
-- production should also grant the app role INSERT/SELECT only. Rows keep the
-- old `detail` payload for compatibility and the before/after snapshots the
-- admin viewer diffs. `ip_hash` is sha256(salt + address), never the raw IP.
CREATE TABLE IF NOT EXISTS audit_log (
  id text PRIMARY KEY,
  actor text NOT NULL,
  action text NOT NULL,
  object_type text NOT NULL,
  object_id text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS before jsonb;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS after jsonb;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS ip_hash text;

CREATE INDEX IF NOT EXISTS audit_log_at_idx ON audit_log(at DESC);
CREATE INDEX IF NOT EXISTS audit_log_actor_idx ON audit_log(actor);
CREATE INDEX IF NOT EXISTS audit_log_object_idx ON audit_log(object_type, object_id);

CREATE TABLE IF NOT EXISTS member_session (
  token_hash text PRIMARY KEY,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS member_session_member_idx ON member_session(member_id, expires_at);

CREATE TABLE IF NOT EXISTS question_log (
  id text PRIMARY KEY,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  asked_at timestamptz NOT NULL DEFAULT now()
);

-- Row-level security. The server connects as the owner for admin and aggregate reads;
-- a production deployment should also use a non-owner request role so these policies bite.
ALTER TABLE member ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE vote_intention ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenda_view ENABLE ROW LEVEL SECURITY;
ALTER TABLE proxy_form ENABLE ROW LEVEL SECURITY;
ALTER TABLE backing ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE assembly_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS member_self ON member;
CREATE POLICY member_self ON member
  USING (id = current_setting('app.member_id', true))
  WITH CHECK (id = current_setting('app.member_id', true));

DROP POLICY IF EXISTS membership_self ON membership;
CREATE POLICY membership_self ON membership
  USING (member_id = current_setting('app.member_id', true))
  WITH CHECK (member_id = current_setting('app.member_id', true));

DROP POLICY IF EXISTS vote_intention_self ON vote_intention;
CREATE POLICY vote_intention_self ON vote_intention
  USING (member_id = current_setting('app.member_id', true))
  WITH CHECK (member_id = current_setting('app.member_id', true));

DROP POLICY IF EXISTS agenda_view_self ON agenda_view;
CREATE POLICY agenda_view_self ON agenda_view
  USING (member_id = current_setting('app.member_id', true))
  WITH CHECK (member_id = current_setting('app.member_id', true));

DROP POLICY IF EXISTS proxy_form_self ON proxy_form;
CREATE POLICY proxy_form_self ON proxy_form
  USING (member_id = current_setting('app.member_id', true))
  WITH CHECK (member_id = current_setting('app.member_id', true));

DROP POLICY IF EXISTS member_event_self ON member_event;
CREATE POLICY member_event_self ON member_event
  USING (member_id = current_setting('app.member_id', true))
  WITH CHECK (member_id = current_setting('app.member_id', true));

DROP POLICY IF EXISTS assembly_feedback_self ON assembly_feedback;
CREATE POLICY assembly_feedback_self ON assembly_feedback
  USING (member_id = current_setting('app.member_id', true))
  WITH CHECK (member_id = current_setting('app.member_id', true));

DROP POLICY IF EXISTS backing_self_or_named ON backing;
CREATE POLICY backing_self_or_named ON backing
  FOR SELECT
  USING (member_id = current_setting('app.member_id', true) OR named);

DROP POLICY IF EXISTS backing_write_self ON backing;
CREATE POLICY backing_write_self ON backing
  FOR INSERT
  WITH CHECK (member_id = current_setting('app.member_id', true));

DROP POLICY IF EXISTS backing_update_self ON backing;
CREATE POLICY backing_update_self ON backing
  FOR UPDATE
  USING (member_id = current_setting('app.member_id', true))
  WITH CHECK (member_id = current_setting('app.member_id', true));

DROP POLICY IF EXISTS backing_delete_self ON backing;
CREATE POLICY backing_delete_self ON backing
  FOR DELETE
  USING (member_id = current_setting('app.member_id', true));

-- A published (approved) summary must always carry its reviewer and review time.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'agenda_item_approved_has_reviewer') THEN
    ALTER TABLE agenda_item
      ADD CONSTRAINT agenda_item_approved_has_reviewer
      CHECK (status <> 'approved' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL));
  END IF;
END $$;

-- Latest citation-verification and neutrality report for the item's summary.
ALTER TABLE agenda_item ADD COLUMN IF NOT EXISTS checks jsonb;

-- Web push (EDI-50): one row per browser/device, plus per-type preferences and quiet hours.
CREATE TABLE IF NOT EXISTS push_subscription (
  id text PRIMARY KEY,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS push_subscription_member_idx ON push_subscription(member_id);

-- A missing row means "enabled" so new notification types are on by default.
CREATE TABLE IF NOT EXISTS push_preference (
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('assembly_announced', 'deadline_reminder', 'summary_published', 'proposal_milestone')),
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, type)
);

-- Quiet hours are per member (not per type): local HH:MM in the member's IANA timezone.
CREATE TABLE IF NOT EXISTS push_quiet_hours (
  member_id text PRIMARY KEY REFERENCES member(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  quiet_hours_start text NOT NULL DEFAULT '22:00' CHECK (quiet_hours_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  quiet_hours_end text NOT NULL DEFAULT '08:00' CHECK (quiet_hours_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  timezone text NOT NULL DEFAULT 'Europe/Bucharest',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- EDI-48: membership proof upload and verification queue (idempotent).
-- Membership status lifecycle: claimed -> pending -> verified | rejected (rejected -> pending on re-upload).
ALTER TABLE membership ADD COLUMN IF NOT EXISTS rejection_reason text;
ALTER TABLE membership ADD COLUMN IF NOT EXISTS verified_by text;

-- Databases created before the lifecycle existed may carry a narrower status CHECK.
DO $$
DECLARE
  existing text;
BEGIN
  SELECT conname INTO existing
  FROM pg_constraint
  WHERE conrelid = 'membership'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%status%'
    AND pg_get_constraintdef(oid) NOT ILIKE '%rejected%'
  LIMIT 1;
  IF existing IS NOT NULL THEN
    EXECUTE format('ALTER TABLE membership DROP CONSTRAINT %I', existing);
    ALTER TABLE membership ADD CONSTRAINT membership_status_check
      CHECK (status IN ('claimed', 'pending', 'verified', 'rejected'));
  END IF;
END $$;

-- One proof per member and society. The file lives in private storage under a random
-- storage_key (never a member-provided name); only this row and membership.verified_at
-- outlive the file, and the row is removed once delete_after passes.
CREATE TABLE IF NOT EXISTS membership_proof (
  id text PRIMARY KEY,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  society_id text NOT NULL REFERENCES society(id) ON DELETE CASCADE,
  storage_key text NOT NULL,
  mime text NOT NULL CHECK (mime IN ('application/pdf', 'image/jpeg', 'image/png')),
  size integer NOT NULL CHECK (size > 0),
  sha256 text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  delete_after timestamptz,
  UNIQUE (member_id, society_id)
);

CREATE INDEX IF NOT EXISTS membership_proof_status_idx ON membership_proof(status, uploaded_at);
CREATE INDEX IF NOT EXISTS membership_proof_delete_idx ON membership_proof(delete_after);

ALTER TABLE membership_proof ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS membership_proof_self ON membership_proof;
CREATE POLICY membership_proof_self ON membership_proof
  USING (member_id = current_setting('app.member_id', true))
  WITH CHECK (member_id = current_setting('app.member_id', true));

-- Email notifications (EDI-49). The address is optional and is collected only from the
-- notification preferences screen, together with an explicit opt-in.
ALTER TABLE member ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE member ADD COLUMN IF NOT EXISTS email_consent_at timestamptz;
ALTER TABLE member ADD COLUMN IF NOT EXISTS email_suppressed_at timestamptz;

CREATE TABLE IF NOT EXISTS email_preference (
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('assembly_announced', 'proxy_deadline', 'proposal_deadline', 'summary_published')),
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, category)
);

CREATE TABLE IF NOT EXISTS email_outbox (
  id text PRIMARY KEY,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('assembly_announced', 'proxy_deadline', 'proposal_deadline', 'summary_published')),
  event_key text NOT NULL,
  to_address text NOT NULL,
  subject text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  provider_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (member_id, event_key)
);

CREATE INDEX IF NOT EXISTS email_outbox_due_idx ON email_outbox(status, next_attempt_at);

-- EDI-55: proposer role and proposal moderation. Idempotent, append-only.
-- Proposals move draft -> pending_review -> open | rejected. Only `open` (and
-- historical `closed`) proposals are public.
DO $$
DECLARE
  existing record;
BEGIN
  FOR existing IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'proposal'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%status%'
      AND pg_get_constraintdef(oid) NOT LIKE '%pending_review%'
  LOOP
    EXECUTE format('ALTER TABLE proposal DROP CONSTRAINT %I', existing.conname);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proposal_status_values') THEN
    ALTER TABLE proposal
      ADD CONSTRAINT proposal_status_values
      CHECK (status IN ('draft', 'pending_review', 'open', 'closed', 'rejected'));
  END IF;
END $$;

ALTER TABLE proposal ADD COLUMN IF NOT EXISTS requested_action text;
ALTER TABLE proposal ADD COLUMN IF NOT EXISTS rejection_reason text;
ALTER TABLE proposal ADD COLUMN IF NOT EXISTS reviewed_by text;
ALTER TABLE proposal ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE proposal ADD COLUMN IF NOT EXISTS submitted_at timestamptz;
-- The proposer's name is shown publicly only when they opt in; otherwise "Membru verificat".
ALTER TABLE proposal ADD COLUMN IF NOT EXISTS proposer_public boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS proposal_proposer_idx ON proposal(proposer_id, status);

CREATE TABLE IF NOT EXISTS proposer_grant (
  member_id text PRIMARY KEY REFERENCES member(id) ON DELETE CASCADE,
  granted_by text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS proposal_edit (
  id text PRIMARY KEY,
  proposal_id text NOT NULL REFERENCES proposal(id) ON DELETE CASCADE,
  editor text NOT NULL,
  editor_role text NOT NULL CHECK (editor_role IN ('admin', 'proposer')),
  note text,
  before_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  after_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS proposal_edit_proposal_idx ON proposal_edit(proposal_id, at);

CREATE TABLE IF NOT EXISTS proposal_report (
  id text PRIMARY KEY,
  proposal_id text NOT NULL REFERENCES proposal(id) ON DELETE CASCADE,
  reporter_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by text,
  UNIQUE (proposal_id, reporter_id)
);

-- EDI-43: AI cost accounting. One row per model call, with token counts and the
-- price-derived cost. Deliberately no prompt, completion or question text: the
-- table exists to enforce caps, not to keep what members asked. `member_id`
-- holds a salted hash of the member id (never the raw id).
CREATE TABLE IF NOT EXISTS ai_usage (
  id text PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  feature text NOT NULL CHECK (feature IN ('summary', 'check', 'ask')),
  model text NOT NULL,
  input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cost_usd numeric(12, 6) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
  member_id text
);

CREATE INDEX IF NOT EXISTS ai_usage_at_idx ON ai_usage(at DESC);
CREATE INDEX IF NOT EXISTS ai_usage_feature_idx ON ai_usage(feature, at DESC);
CREATE INDEX IF NOT EXISTS ai_usage_member_idx ON ai_usage(member_id, at DESC);

-- EDI-67: the member's consent link to the tracking engine. It stores no
-- earnings data and no usable token: only the hash of the short-lived scoped
-- token, so a database read cannot be replayed against the engine.
CREATE TABLE IF NOT EXISTS engine_link (
  member_id text PRIMARY KEY REFERENCES member(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  connected_at timestamptz NOT NULL DEFAULT now(),
  token_expires_at timestamptz,
  revoked_at timestamptz
);

ALTER TABLE engine_link ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS engine_link_self ON engine_link;
CREATE POLICY engine_link_self ON engine_link
  USING (member_id = current_setting('app.member_id', true))
  WITH CHECK (member_id = current_setting('app.member_id', true));

-- EDI-68: record that a proposer prepared a submission pack ("prepared", never "submitted").
-- named_backer_ids is an id-only snapshot of the opted-in backers; names are not copied.
CREATE TABLE IF NOT EXISTS proposal_pack (
  id text PRIMARY KEY,
  proposal_id text NOT NULL REFERENCES proposal(id) ON DELETE CASCADE,
  prepared_by text REFERENCES member(id) ON DELETE SET NULL,
  prepared_at timestamptz NOT NULL DEFAULT now(),
  -- Pack layout/wording version (submission-pack.ts PACK_VERSION).
  pack_version integer NOT NULL,
  backers_total integer NOT NULL,
  named_backer_ids jsonb NOT NULL DEFAULT '[]'::jsonb
);

-- Add the column for databases created by an earlier build of this feature.
ALTER TABLE proposal_pack ADD COLUMN IF NOT EXISTS pack_version integer NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS proposal_pack_proposal_idx ON proposal_pack(proposal_id, prepared_at);

-- E-signature (EDI-53). This row only tracks the provider hand-off: the document
-- bytes are streamed to the provider and never stored here. Status is deliberately
-- limited to the member's own action; Quorum never marks a proxy as "submitted".
CREATE TABLE IF NOT EXISTS esign_request (
  id text PRIMARY KEY,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('proxy', 'ballot')),
  assembly_id text NOT NULL REFERENCES assembly(id) ON DELETE CASCADE,
  provider text NOT NULL,
  request_id text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'signing_requested'
    CHECK (status IN ('signing_requested', 'signed_by_member', 'failed')),
  signature_level text CHECK (signature_level IN ('simple', 'advanced', 'qualified')),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS esign_request_member_idx
  ON esign_request(member_id, assembly_id, created_at DESC);

ALTER TABLE esign_request ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS esign_request_self ON esign_request;
CREATE POLICY esign_request_self ON esign_request
  USING (member_id = current_setting('app.member_id', true))
  WITH CHECK (member_id = current_setting('app.member_id', true));

