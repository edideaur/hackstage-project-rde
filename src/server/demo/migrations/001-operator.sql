CREATE TABLE IF NOT EXISTS public.demo_operator_review (
  member_id text REFERENCES public.member(id) ON DELETE CASCADE,
  item_id text,
  summary text NOT NULL CHECK (length(summary) BETWEEN 1 AND 1000),
  status text NOT NULL CHECK (status IN ('needs_review', 'approved', 'changes_requested')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  PRIMARY KEY (member_id, item_id)
);

REVOKE ALL ON public.demo_operator_review FROM PUBLIC, quorum_royalty;
