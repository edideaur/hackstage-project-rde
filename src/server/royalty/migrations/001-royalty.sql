CREATE SCHEMA IF NOT EXISTS royalty;

DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'quorum_royalty') THEN
    CREATE ROLE quorum_royalty NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
  EXECUTE format('GRANT quorum_royalty TO %I', current_user);
END $$;

CREATE OR REPLACE FUNCTION royalty.current_member() RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog
AS $$ SELECT nullif(current_setting('app.member_id', true), '') $$;

CREATE TABLE IF NOT EXISTS public.workspace (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  kind text NOT NULL CHECK (kind IN ('label', 'publisher', 'artist_self')),
  created_by text REFERENCES public.member(id) ON DELETE SET NULL,
  CHECK (kind <> 'artist_self' OR created_by IS NOT NULL)
);
-- An artist workspace belongs to one member. Removing that account removes its data.
CREATE TABLE IF NOT EXISTS public.workspace_member (
  workspace_id uuid REFERENCES public.workspace(id) ON DELETE CASCADE,
  member_id text REFERENCES public.member(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'analyst')),
  PRIMARY KEY (workspace_id, member_id)
);
CREATE INDEX IF NOT EXISTS workspace_member_lookup ON public.workspace_member(member_id, workspace_id);
CREATE UNIQUE INDEX IF NOT EXISTS workspace_personal ON public.workspace(created_by) WHERE kind = 'artist_self';

CREATE OR REPLACE FUNCTION royalty.delete_personal_workspace() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog
AS $$ BEGIN
  DELETE FROM public.workspace WHERE kind = 'artist_self' AND created_by = OLD.id;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS delete_personal_workspace ON public.member;
CREATE TRIGGER delete_personal_workspace BEFORE DELETE ON public.member
FOR EACH ROW EXECUTE FUNCTION royalty.delete_personal_workspace();

CREATE OR REPLACE FUNCTION royalty.workspace_role(target uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $$ SELECT role FROM public.workspace_member WHERE workspace_id = target AND member_id = royalty.current_member() $$;

CREATE OR REPLACE FUNCTION royalty.create_workspace(target uuid, label text, category text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$ DECLARE created uuid; actor text := royalty.current_member();
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Missing member' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.workspace(id, name, kind, created_by)
    VALUES (target, label, category, actor)
    ON CONFLICT (created_by) WHERE kind = 'artist_self' DO NOTHING
    RETURNING id INTO created;
  IF created IS NOT NULL THEN
    INSERT INTO public.workspace_member VALUES (created, actor, 'owner');
  ELSE
    SELECT id INTO created FROM public.workspace WHERE created_by = actor AND kind = 'artist_self';
  END IF;
  RETURN created;
END $$;

CREATE TABLE IF NOT EXISTS royalty.yt_connection (
  workspace_id uuid PRIMARY KEY REFERENCES public.workspace(id) ON DELETE CASCADE,
  account text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('label', 'publisher', 'channel')),
  token_encrypted text,
  capabilities jsonb NOT NULL,
  synthetic boolean NOT NULL DEFAULT false,
  connected_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS royalty.yt_channel (
  workspace_id uuid REFERENCES public.workspace(id) ON DELETE CASCADE,
  id text, title text NOT NULL, PRIMARY KEY (workspace_id, id)
);
CREATE TABLE IF NOT EXISTS royalty.yt_video (
  workspace_id uuid REFERENCES public.workspace(id) ON DELETE CASCADE,
  id text, channel_id text, title text NOT NULL, views bigint CHECK (views >= 0),
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, channel_id) REFERENCES royalty.yt_channel(workspace_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS royalty.yt_asset (
  workspace_id uuid REFERENCES public.workspace(id) ON DELETE CASCADE,
  id text, kind text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}', PRIMARY KEY (workspace_id, id)
);
CREATE TABLE IF NOT EXISTS royalty.yt_asset_relationship (
  workspace_id uuid, asset_id text, related_id text, kind text,
  PRIMARY KEY (workspace_id, asset_id, related_id, kind),
  FOREIGN KEY (workspace_id, asset_id) REFERENCES royalty.yt_asset(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, related_id) REFERENCES royalty.yt_asset(workspace_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS royalty.yt_asset_ownership (
  workspace_id uuid, asset_id text, country text, owner text, share numeric CHECK (share BETWEEN 0 AND 1),
  PRIMARY KEY (workspace_id, asset_id, country, owner),
  FOREIGN KEY (workspace_id, asset_id) REFERENCES royalty.yt_asset(workspace_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS royalty.yt_asset_conflict (
  workspace_id uuid, asset_id text, country text, detail jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (workspace_id, asset_id, country),
  FOREIGN KEY (workspace_id, asset_id) REFERENCES royalty.yt_asset(workspace_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS royalty.yt_claim (
  workspace_id uuid, id text, asset_id text NOT NULL, video_id text NOT NULL, status text NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, asset_id) REFERENCES royalty.yt_asset(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, video_id) REFERENCES royalty.yt_video(workspace_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS royalty.yt_report_file (
  workspace_id uuid REFERENCES public.workspace(id) ON DELETE CASCADE,
  id text, report_type text NOT NULL, checksum text, processed_at timestamptz,
  PRIMARY KEY (workspace_id, id)
);
CREATE TABLE IF NOT EXISTS royalty.yt_usage_day (
  workspace_id uuid, video_id text, day date, country text, views bigint NOT NULL CHECK (views >= 0),
  PRIMARY KEY (workspace_id, video_id, day, country),
  FOREIGN KEY (workspace_id, video_id) REFERENCES royalty.yt_video(workspace_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS royalty.yt_usage_month (
  workspace_id uuid REFERENCES public.workspace(id) ON DELETE CASCADE,
  id text, work_ref text NOT NULL, month date NOT NULL, country text NOT NULL, views bigint NOT NULL CHECK (views >= 0),
  label_bani bigint, covered boolean NOT NULL DEFAULT true, conflict boolean NOT NULL DEFAULT false,
  ugc_views bigint NOT NULL DEFAULT 0 CHECK (ugc_views BETWEEN 0 AND views), PRIMARY KEY (workspace_id, id)
);
CREATE TABLE IF NOT EXISTS royalty.yt_sm_row (
  workspace_id uuid, report_id text, row_number int, payload jsonb NOT NULL,
  PRIMARY KEY (workspace_id, report_id, row_number),
  FOREIGN KEY (workspace_id, report_id) REFERENCES royalty.yt_report_file(workspace_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS royalty.work (
  workspace_id uuid REFERENCES public.workspace(id) ON DELETE CASCADE,
  id text, title text NOT NULL, iswc text, society_id text NOT NULL,
  share numeric CHECK (share BETWEEN 0 AND 1),
  import_id uuid,
  PRIMARY KEY (workspace_id, id)
);
CREATE TABLE IF NOT EXISTS royalty.work_writer (
  workspace_id uuid, work_id text, writer text, ipi text, share numeric CHECK (share BETWEEN 0 AND 1),
  PRIMARY KEY (workspace_id, work_id, writer),
  FOREIGN KEY (workspace_id, work_id) REFERENCES royalty.work(workspace_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS royalty.recording (
  workspace_id uuid, id text, work_id text NOT NULL, isrc text, title text NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, work_id) REFERENCES royalty.work(workspace_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS royalty.video_recording (
  workspace_id uuid, video_id text, recording_id text,
  PRIMARY KEY (workspace_id, video_id, recording_id),
  FOREIGN KEY (workspace_id, video_id) REFERENCES royalty.yt_video(workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, recording_id) REFERENCES royalty.recording(workspace_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS royalty.import_file (
  workspace_id uuid REFERENCES public.workspace(id) ON DELETE CASCADE,
  id uuid, name text NOT NULL, kind text NOT NULL CHECK (kind IN ('statement', 'repertoire')),
  checksum text NOT NULL, status text NOT NULL CHECK (status IN ('review', 'confirmed', 'failed')),
  review jsonb NOT NULL, synthetic boolean NOT NULL DEFAULT false, uploaded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id), UNIQUE (workspace_id, kind, checksum)
);
CREATE TABLE IF NOT EXISTS royalty.statement_line (
  workspace_id uuid, import_id uuid, row_number int, work_ref text, title text, iswc text,
  society_id text NOT NULL, country text, period text NOT NULL, paid_bani bigint NOT NULL,
  reported_share numeric CHECK (reported_share BETWEEN 0 AND 1),
  PRIMARY KEY (workspace_id, import_id, row_number),
  FOREIGN KEY (workspace_id, import_id) REFERENCES royalty.import_file(workspace_id, id) ON DELETE CASCADE
);
ALTER TABLE royalty.statement_line ADD COLUMN IF NOT EXISTS source_quote text;
CREATE TABLE IF NOT EXISTS royalty.country_assumption (
  workspace_id uuid REFERENCES public.workspace(id) ON DELETE CASCADE,
  country text, rate_bani_per_thousand numeric NOT NULL CHECK (rate_bani_per_thousand >= 0),
  commission numeric NOT NULL CHECK (commission BETWEEN 0 AND 1),
  lag_months int NOT NULL CHECK (lag_months >= 0), source text NOT NULL, confidence text NOT NULL,
  PRIMARY KEY (workspace_id, country)
);
CREATE TABLE IF NOT EXISTS royalty.fx_rate (
  workspace_id uuid REFERENCES public.workspace(id) ON DELETE CASCADE,
  currency text, day date, ron_per_unit numeric NOT NULL CHECK (ron_per_unit > 0), source text NOT NULL,
  PRIMARY KEY (workspace_id, currency, day)
);
CREATE TABLE IF NOT EXISTS royalty.expectation (
  workspace_id uuid, work_id text, country text, period text, detail jsonb NOT NULL,
  PRIMARY KEY (workspace_id, work_id, country, period),
  FOREIGN KEY (workspace_id, work_id) REFERENCES royalty.work(workspace_id, id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS royalty.issue (
  workspace_id uuid REFERENCES public.workspace(id) ON DELETE CASCADE,
  id text, type text NOT NULL, society_id text NOT NULL, work_id text, country text, period text NOT NULL,
  at_stake_bani bigint, evidence jsonb NOT NULL,
  PRIMARY KEY (workspace_id, id),
  FOREIGN KEY (workspace_id, work_id) REFERENCES royalty.work(workspace_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.work_share (
  workspace_id uuid, work_id text, member_id text REFERENCES public.member(id) ON DELETE CASCADE,
  shared_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz,
  PRIMARY KEY (workspace_id, work_id, member_id),
  FOREIGN KEY (workspace_id, work_id) REFERENCES royalty.work(workspace_id, id) ON DELETE CASCADE
);
ALTER TABLE public.proposal ADD COLUMN IF NOT EXISTS origin_issue_type text;
ALTER TABLE public.agenda_item ADD COLUMN IF NOT EXISTS related_issue_types text[];
CREATE TABLE IF NOT EXISTS public.issue_fix_link (
  id uuid PRIMARY KEY,
  issue_type text NOT NULL,
  society_id text NOT NULL REFERENCES public.society(id) ON DELETE CASCADE,
  proposal_id text REFERENCES public.proposal(id) ON DELETE CASCADE,
  agenda_item_id text REFERENCES public.agenda_item(id) ON DELETE CASCADE,
  explanation text NOT NULL,
  CHECK (proposal_id IS NOT NULL OR agenda_item_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS issue_fix_type ON public.issue_fix_link(issue_type, society_id);

ALTER TABLE public.workspace ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_member ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_share ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS workspace_read ON public.workspace;
CREATE POLICY workspace_read ON public.workspace FOR SELECT TO quorum_royalty
  USING (royalty.workspace_role(id) IS NOT NULL);
DROP POLICY IF EXISTS workspace_member_read ON public.workspace_member;
CREATE POLICY workspace_member_read ON public.workspace_member FOR SELECT TO quorum_royalty
  USING (member_id = royalty.current_member() OR royalty.workspace_role(workspace_id) = 'owner');
DROP POLICY IF EXISTS workspace_member_invite ON public.workspace_member;
CREATE POLICY workspace_member_invite ON public.workspace_member FOR INSERT TO quorum_royalty
  WITH CHECK (role = 'analyst' AND royalty.workspace_role(workspace_id) = 'owner'
    AND EXISTS (SELECT FROM public.workspace w WHERE w.id = workspace_id AND w.kind <> 'artist_self'));
DROP POLICY IF EXISTS work_share_read ON public.work_share;
CREATE POLICY work_share_read ON public.work_share FOR SELECT TO quorum_royalty
  USING (member_id = royalty.current_member() OR royalty.workspace_role(workspace_id) IS NOT NULL);
DROP POLICY IF EXISTS work_share_write ON public.work_share;
CREATE POLICY work_share_write ON public.work_share FOR ALL TO quorum_royalty
  USING (royalty.workspace_role(workspace_id) = 'owner')
  WITH CHECK (royalty.workspace_role(workspace_id) = 'owner'
    AND EXISTS (SELECT FROM public.workspace w WHERE w.id = workspace_id AND w.kind <> 'artist_self'));

-- A separate projection for the personal screen; a share never grants raw
-- statement, issue, label-revenue or connection access.
CREATE OR REPLACE FUNCTION royalty.shared_works() RETURNS TABLE (
  share_id text, work_id text, title text, workspace_name text, expected_bani double precision, received_bani double precision
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $$
  SELECT s.workspace_id::text || ':' || w.id, w.id, w.title, ws.name, sums.expected_bani, sums.received_bani
  FROM public.work_share s
  JOIN royalty.work w ON (w.workspace_id, w.id) = (s.workspace_id, s.work_id)
  JOIN public.workspace ws ON ws.id = s.workspace_id
  LEFT JOIN LATERAL (
    SELECT sum((e.detail->>'expectedBani')::double precision) AS expected_bani,
           sum((e.detail->>'receivedBani')::double precision) AS received_bani
    FROM royalty.expectation e WHERE (e.workspace_id, e.work_id) = (w.workspace_id, w.id)
  ) sums ON true
  WHERE s.member_id = royalty.current_member() AND s.revoked_at IS NULL
  ORDER BY w.title, s.workspace_id, w.id
$$;

DO $$ DECLARE name text;
BEGIN
  FOR name IN SELECT tablename FROM pg_tables WHERE schemaname = 'royalty' LOOP
    EXECUTE format('ALTER TABLE royalty.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('DROP POLICY IF EXISTS workspace_access ON royalty.%I', name);
    EXECUTE format('CREATE POLICY workspace_access ON royalty.%I TO quorum_royalty USING (royalty.workspace_role(workspace_id) IS NOT NULL)', name);
  END LOOP;
END $$;
DROP POLICY IF EXISTS workspace_access ON royalty.yt_connection;
CREATE POLICY workspace_access ON royalty.yt_connection FOR SELECT TO quorum_royalty
  USING (royalty.workspace_role(workspace_id) IS NOT NULL);
DROP POLICY IF EXISTS connection_owner ON royalty.yt_connection;
CREATE POLICY connection_owner ON royalty.yt_connection FOR ALL TO quorum_royalty
  USING (royalty.workspace_role(workspace_id) = 'owner')
  WITH CHECK (royalty.workspace_role(workspace_id) = 'owner');

REVOKE ALL ON SCHEMA royalty FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA royalty FROM PUBLIC;
GRANT USAGE ON SCHEMA royalty, public TO quorum_royalty;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA royalty TO quorum_royalty;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA royalty TO quorum_royalty;
GRANT SELECT ON public.workspace, public.workspace_member, public.work_share TO quorum_royalty;
GRANT INSERT ON public.workspace_member TO quorum_royalty;
GRANT INSERT, UPDATE ON public.work_share TO quorum_royalty;
GRANT INSERT ON public.audit_log TO quorum_royalty;
REVOKE ALL ON public.vote_intention, public.proxy_form, public.backing FROM quorum_royalty, PUBLIC;
