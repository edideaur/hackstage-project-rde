import type {FixLink, IssueType} from '../../shared/royalty';
import type {Database} from '../db';

export async function proposalsForIssueType(db: Database, types: IssueType[]) {
  const fixes: Partial<Record<IssueType, Record<string, FixLink[]>>> = {};
  if (!types.length) return fixes;
  const links = await db.query<FixLink & {type: IssueType; societyId: string}>(`
    SELECT f.issue_type AS type, f.society_id AS "societyId", p.id AS "proposalId",
           ai.id AS "agendaItemId", a.id AS "assemblyId", f.explanation
    FROM public.issue_fix_link f
    LEFT JOIN public.proposal p ON p.id = f.proposal_id AND p.society_id = f.society_id
      AND p.status IN ('open','closed')
    LEFT JOIN public.agenda_item ai ON ai.id = f.agenda_item_id AND ai.status = 'approved'
    LEFT JOIN public.assembly a ON a.id = ai.assembly_id AND a.society_id = f.society_id AND a.status <> 'draft'
    WHERE f.issue_type = ANY(ARRAY(SELECT jsonb_array_elements_text($1::text::jsonb)))
      AND (p.id IS NOT NULL OR a.id IS NOT NULL)
    ORDER BY f.id
  `, [JSON.stringify(types)]);
  for (const {type, societyId, ...link} of links) {
    (fixes[type] ??= {})[societyId] ??= [];
    fixes[type]![societyId].push(link);
  }
  return fixes;
}
