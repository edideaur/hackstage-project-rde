import type {MessageKey} from '../i18n/messages/ro';
import {
  assembliesPath,
  earningsPath,
  joinPath,
  membersPath,
  participationPath,
  privacyPath,
  proposalsPath,
  societiesPath,
} from '../quorum/navigation';

export const pushPath = `${membersPath}/push`;

export const memberPaths = {
  home: membersPath,
  societies: societiesPath,
  assemblies: assembliesPath,
  proposals: proposalsPath,
  proposalNew: `${proposalsPath}/new`,
  earnings: earningsPath,
  join: joinPath,
  privacy: privacyPath,
  privacyEn: `${membersPath}/privacy/en`,
  cookiePolicy: `${membersPath}/privacy/cookies`,
  report: participationPath,
  push: pushPath,
  notifications: `${membersPath}/notifications`,
} as const;

export function assemblyPath(id: string) {
  return `${assembliesPath}/${id}`;
}

export function proposalPath(id: string) {
  return `${proposalsPath}/${id}`;
}

export type MemberPage =
  | {page: 'home'}
  | {page: 'societies'}
  | {page: 'assemblies'}
  | {page: 'assembly'; id: string}
  | {page: 'proposals'}
  | {page: 'proposal'; id: string}
  | {page: 'proposalNew'}
  | {page: 'earnings'}
  | {page: 'report'}
  | {page: 'join'}
  | {page: 'privacy'}
  | {page: 'privacyEn'}
  | {page: 'cookies'}
  | {page: 'push'}
  | {page: 'notifications'}
  | {page: 'notFound'};

export function matchMemberRoute(pathname: string): MemberPage {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

  if (path === memberPaths.home) return {page: 'home'};
  if (path === memberPaths.societies) return {page: 'societies'};
  if (path === memberPaths.assemblies) return {page: 'assemblies'};
  if (path === memberPaths.proposals) return {page: 'proposals'};
  if (path === memberPaths.proposalNew) return {page: 'proposalNew'};
  if (path === memberPaths.earnings) return {page: 'earnings'};
  if (path === memberPaths.report) return {page: 'report'};
  if (path === memberPaths.join) return {page: 'join'};
  if (path === memberPaths.privacy) return {page: 'privacy'};
  if (path === memberPaths.privacyEn) return {page: 'privacyEn'};
  if (path === memberPaths.cookiePolicy) return {page: 'cookies'};
  if (path === memberPaths.push) return {page: 'push'};
  if (path === memberPaths.notifications) return {page: 'notifications'};

  const assembly = path.match(/^\/members\/assemblies\/([^/]+)$/);
  if (assembly) return {page: 'assembly', id: decodeURIComponent(assembly[1])};

  const proposal = path.match(/^\/members\/proposals\/([^/]+)$/);
  if (proposal) return {page: 'proposal', id: decodeURIComponent(proposal[1])};

  return {page: 'notFound'};
}

export const memberNavigation = [
  {path: memberPaths.home, labelKey: 'app.titleHome', icon: 'viewColumns' as const},
  {path: memberPaths.assemblies, labelKey: 'app.titleAssemblies', icon: 'calendar' as const},
  {path: memberPaths.proposals, labelKey: 'app.titleProposals', icon: 'check' as const},
  {path: memberPaths.societies, labelKey: 'app.titleSocieties', icon: 'microphone' as const},
  {path: memberPaths.earnings, labelKey: 'app.titleEarnings', icon: 'clock' as const},
  {path: memberPaths.report, labelKey: 'app.titleReport', icon: 'checkDouble' as const},
  {path: memberPaths.notifications, labelKey: 'app.titleNotifications', icon: 'email' as const},
] satisfies Array<{path: string; labelKey: MessageKey; icon: string}>;

export function isNavigationSelected(current: string, target: string) {
  if (target === memberPaths.home) return current === target;
  return current === target || current.startsWith(`${target}/`);
}
