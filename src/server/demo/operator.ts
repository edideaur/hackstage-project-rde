import type {DemoReviewItem, DemoReviewStatus} from '../../shared/demo-personas';
import {transact, type Database} from '../db';
import {demoSummaries} from '../demo-mode';
import {getRequestMember} from '../member-api';
import {findRecommendation} from '../summary-checks';

type ReviewState = Pick<DemoReviewItem, 'id' | 'summary' | 'status' | 'revision'>;
const initialStatus: DemoReviewStatus[] = ['needs_review', 'changes_requested', 'approved'];
const noStore = {'Cache-Control': 'no-store'};
const json = (body: unknown, status = 200) => Response.json(body, {status, headers: noStore});

export async function seedDemoOperator(db: Database, memberId: string) {
  await transact(db, async tx => {
    for (const [index, item] of demoSummaries.items.entries()) {
      await tx.query(`
        INSERT INTO public.demo_operator_review(member_id, item_id, summary, status) VALUES ($1,$2,$3,$4)
      `, [memberId, item.id, item.summary_short, initialStatus[index] ?? 'needs_review']);
    }
  });
}

export function createDemoOperatorReview(db?: Database) {
  return {
    GET: async (request: Request) => {
      if (!db) return json({message: 'Demonstrația nu este activă.'}, 404);
      const member = await getRequestMember(request, db);
      if (!member) return json({code: 'session_required', message: 'Intră ca operator demo.'}, 401);
      const rows = await db.query<ReviewState>(`
        SELECT item_id AS id, summary, status, revision FROM public.demo_operator_review WHERE member_id = $1
      `, [member.id]);
      if (!rows.length) return json({message: 'Intră ca operator demo.'}, 403);
      const byId = new Map(rows.map(row => [row.id, row]));
      const items: DemoReviewItem[] = demoSummaries.items.flatMap(item => {
        const row = byId.get(item.id);
        return row ? [{
          ...row, title: item.title, source: item.source.documentTitle,
          sourceUrl: item.source.sourceUrl, citation: item.citations[0] ?? null,
        }] : [];
      });
      return json({items});
    },
    PATCH: async (request: Request) => {
      if (!db) return json({message: 'Demonstrația nu este activă.'}, 404);
      const member = await getRequestMember(request, db);
      if (!member) return json({code: 'session_required', message: 'Intră ca operator demo.'}, 401);
      const body = await request.json().catch(() => null);
      const summary = typeof body?.summary === 'string' ? body.summary.trim() : '';
      const status: DemoReviewStatus | undefined = body?.action === 'approve' ? 'approved'
        : body?.action === 'request_changes' ? 'changes_requested'
          : body?.action === 'save' ? 'needs_review' : undefined;
      if (!status || !summary || summary.length > 1000 || typeof body.id !== 'string'
        || !demoSummaries.items.some(item => item.id === body.id)
        || !Number.isInteger(body.revision) || body.revision < 1 || body.revision >= 2_147_483_647) {
        return json({message: 'Revizuirea nu este validă.'}, 400);
      }
      if (status === 'approved' && findRecommendation(summary)) {
        return json({message: 'Formulează rezumatul neutru înainte de aprobare.'}, 422);
      }
      const [updated] = await db.query<ReviewState>(`
        UPDATE public.demo_operator_review
        SET summary = $4, status = $5, revision = revision + 1
        WHERE member_id = $1 AND item_id = $2 AND revision = $3
        RETURNING item_id AS id, summary, status, revision
      `, [member.id, body.id, body.revision, summary, status]);
      if (updated) return json({item: updated});
      const [current] = await db.query<ReviewState>(`
        SELECT item_id AS id, summary, status, revision FROM public.demo_operator_review WHERE member_id = $1 AND item_id = $2
      `, [member.id, body.id]);
      if (!current) return json({message: 'Intră ca operator demo.'}, 403);
      return json({message: 'Rezumatul a fost modificat într-o altă filă.', item: current}, 409);
    },
  };
}
