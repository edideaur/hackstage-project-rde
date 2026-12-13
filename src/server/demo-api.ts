// The hosted demo can offer ordinary member onboarding. Only the credential-less
// local demo exposes the operator account seeded by Better Auth.
import type {IpServer} from './audit';
import {isDemoPersona} from '../shared/demo-personas';
import type {Database} from './db';
import {launchDemoPersona, sampleDashboard} from './demo-personas';
import {demoSummaries} from './demo-mode';

const noStore = {'Cache-Control': 'no-store'};

export type DemoAccount = {
  enabled: true;
  admin?: {email: string; password: string};
  member: {name: string; societies: string[]};
  hasPersonas?: boolean;
  operatorReview?: {title: string; summary: string; source: string}[];
};

export function createDemoRoutes(localDemo: boolean, hostedMemberDemo = false, demoDatabase?: Database) {
  return {
    '/api/demo/accounts': {
      GET: () => {
        if (!localDemo && !hostedMemberDemo) {
          return Response.json({enabled: false}, {status: 404, headers: noStore});
        }
        const body: DemoAccount = {
          enabled: true,
          ...(localDemo ? {admin: {email: 'demo@everyday.gallery', password: 'gallery-preview'}} : {}),
          member: {name: 'Membru demo', societies: ['upfr', 'ucmr-ada', 'credidam']},
          ...(demoDatabase ? {
            hasPersonas: true,
            operatorReview: demoSummaries.items.map(item => ({
              title: item.title, summary: item.summary_short, source: item.source.documentTitle,
            })),
          } : {}),
        };
        return Response.json(body, {headers: noStore});
      },
    },
    '/api/demo/sample': {
      GET: () => demoDatabase
        ? Response.json(sampleDashboard(), {headers: noStore})
        : Response.json({enabled: false}, {status: 404, headers: noStore}),
    },
    '/api/demo/start': {
      POST: async (request: Request) => {
        if (!demoDatabase) return Response.json({enabled: false}, {status: 404, headers: noStore});
        const body = await request.json().catch(() => null);
        if (!isDemoPersona(body?.persona)) {
          return Response.json({message: 'Alege un rol demonstrativ.'}, {status: 400, headers: noStore});
        }
        try {
          return await launchDemoPersona(demoDatabase, request, body.persona);
        } catch (error) {
          console.error('Demo session setup failed:', error instanceof Error ? error.name : '');
          return Response.json({message: 'Spațiul demonstrativ nu a putut fi pregătit.'}, {status: 503, headers: noStore});
        }
      },
    },
  };
}

export type DemoRoutes = ReturnType<typeof createDemoRoutes>;
export type DemoServer = IpServer;
