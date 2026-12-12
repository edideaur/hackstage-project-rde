// The hosted demo can offer ordinary member onboarding. Only the credential-less
// local demo exposes the operator account seeded by Better Auth.
import type {IpServer} from './audit';

const noStore = {'Cache-Control': 'no-store'};

export type DemoAccount = {
  enabled: true;
  admin?: {email: string; password: string};
  member: {name: string; societies: string[]};
};

export function createDemoRoutes(localDemo: boolean, hostedMemberDemo = false) {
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
        };
        return Response.json(body, {headers: noStore});
      },
    },
  };
}

export type DemoRoutes = ReturnType<typeof createDemoRoutes>;
export type DemoServer = IpServer;
