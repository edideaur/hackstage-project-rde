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
  civicHome: `${societiesPath}/overview`,
  songs: `${membersPath}/songs`,
  issues: `${membersPath}/issues`,
  moneySettings: `${membersPath}/money/settings`,
  moneySources: `${membersPath}/money/sources`,
  moneyDemo: `${membersPath}/demo`,
  demoOperator: `${membersPath}/demo/operator`,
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
  | {page: 'civicHome'}
  | {page: 'songs'}
  | {page: 'song'; id: string}
  | {page: 'issues'}
  | {page: 'moneySettings'}
  | {page: 'moneySources'}
  | {page: 'moneyDemo'; songId?: string; sources?: boolean}
  | {page: 'demoOperator'}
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
  if (path === memberPaths.civicHome) return {page: 'civicHome'};
  if (path === memberPaths.songs) return {page: 'songs'};
  if (path === memberPaths.issues) return {page: 'issues'};
  if (path === memberPaths.moneySettings) return {page: 'moneySettings'};
  if (path === memberPaths.moneySources) return {page: 'moneySources'};
  if (path === memberPaths.demoOperator) return {page: 'demoOperator'};
  if (path === memberPaths.moneyDemo || path === `${memberPaths.moneyDemo}/sources`) {
    return {page: 'moneyDemo', sources: path.endsWith('/sources')};
  }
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

  const song = path.match(/^\/members\/songs\/([A-Za-z0-9][A-Za-z0-9_.-]{0,79})$/);
  if (song) return {page: 'song', id: song[1]};
  const sampleSong = path.match(/^\/members\/demo\/songs\/([A-Za-z0-9][A-Za-z0-9_.-]{0,79})$/);
  if (sampleSong) return {page: 'moneyDemo', songId: sampleSong[1]};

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

export const moneyNavigation = [
  {path: memberPaths.home, labelKey: 'money.title', icon: 'viewColumns'},
  {path: memberPaths.songs, labelKey: 'money.songs', icon: 'microphone'},
  {path: memberPaths.issues, labelKey: 'money.issues', icon: 'info'},
  {path: memberPaths.societies, labelKey: 'app.titleSocieties', icon: 'calendar'},
  {path: memberPaths.proposals, labelKey: 'app.titleProposals', icon: 'check'},
] as const;

export function isNavigationSelected(current: string, target: string) {
  if (target === memberPaths.home) return current === target;
  return current === target || current.startsWith(`${target}/`);
}
