export const labelsPath = '/labels';
export const membersPath = '/members';
export const reportPath = `${labelsPath}/reports`;
export const catalogPath = `${labelsPath}/catalog`;
export const copiesPath = `${labelsPath}/copies`;
export const recoveriesPath = `${labelsPath}/recoveries`;
export const assembliesPath = `${membersPath}/assemblies`;
export const proposalsPath = `${membersPath}/proposals`;
export const societiesPath = `${membersPath}/societies`;
export const earningsPath = `${membersPath}/earnings`;
export const royaltiesPath = earningsPath;
export const joinPath = `${membersPath}/join`;
export const privacyPath = `${membersPath}/privacy`;
export const participationPath = `${membersPath}/report`;
export const proxyConfirmPath = '/proxy/confirm';
export const adminPath = '/admin';
export const adminReviewPath = `${adminPath}/review`;
export const adminAuditPath = `${adminPath}/audit`;
export const adminFeedbackPath = `${adminPath}/feedback`;

export function isMemberPath(pathname: string) {
  return pathname === membersPath || pathname.startsWith(`${membersPath}/`);
}

export function isAdminPath(pathname: string) {
  return pathname === adminPath || pathname.startsWith(`${adminPath}/`);
}

export const quorumWorkspaces = {
  labels: {
    title: 'Studio pentru labeluri',
    section: 'Operațiuni de catalog',
    pages: [
      {path: labelsPath, label: 'Prezentare', icon: 'viewColumns'},
      {path: reportPath, label: 'Rapoarte UPFR', icon: 'upload'},
      {path: catalogPath, label: 'Verificare catalog', icon: 'checkDouble'},
      {path: copiesPath, label: 'Copii pe YouTube', icon: 'search'},
      {path: recoveriesPath, label: 'Recuperări viitoare', icon: 'clock'},
    ],
  },
  members: {
    title: 'Spațiul artiștilor',
    section: 'Participare și drepturi',
    pages: [
      {path: membersPath, label: 'Acasă', icon: 'viewColumns'},
      {path: assembliesPath, label: 'Adunări generale', icon: 'calendar'},
      {path: proposalsPath, label: 'Propuneri', icon: 'check'},
      {path: societiesPath, label: 'Societăți', icon: 'microphone'},
      {path: earningsPath, label: 'Drepturi și plăți', icon: 'clock'},
      {path: participationPath, label: 'Participare', icon: 'checkDouble'},
    ],
  },
} as const;

export type QuorumWorkspace = keyof typeof quorumWorkspaces;

export function getQuorumWorkspace(pathname: string): QuorumWorkspace | undefined {
  if (quorumWorkspaces.labels.pages.some(page => page.path === pathname)) return 'labels';
  if (isMemberPath(pathname)) return 'members';
}

export const upfrPolicy =
  'https://upfr.ro/ro/wp-content/uploads/2026/05/Politica-Generala-de-Repartitie-UPFR-2026-05.02.2026.pdf';
