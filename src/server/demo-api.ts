// Demo shortcuts for reviewers. Only the local, credential-less demo exposes
// them; production returns 404 so no password or shortcut ships with a real
// deployment. The admin password is the same local demo credential Better Auth
// seeds in development (see auth-server.ts).
import type {IpServer} from './audit';

const noStore = {'Cache-Control': 'no-store'};

export type DemoAccount = {
  enabled: true;
  admin: {email: string; password: string};
  member: {name: string; societies: string[]};
};

export function createDemoRoutes(isEnabled: boolean) {
  return {
    '/api/demo/accounts': {
      GET: () => {
        if (!isEnabled) return Response.json({enabled: false}, {status: 404, headers: noStore});
        const body: DemoAccount = {
          enabled: true,
          admin: {email: 'demo@everyday.gallery', password: 'gallery-preview'},
          member: {name: 'Membru demo', societies: ['upfr', 'ucmr-ada', 'credidam']},
        };
        return Response.json(body, {headers: noStore});
      },
    },
  };
}

export type DemoRoutes = ReturnType<typeof createDemoRoutes>;
export type DemoServer = IpServer;
