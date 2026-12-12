import {AppShell} from '@astryxdesign/core/AppShell';
import {Icon} from '@astryxdesign/core/Icon';
import {Layout, LayoutContent, LayoutFooter, VStack} from '@astryxdesign/core/Layout';
import {MobileNav} from '@astryxdesign/core/MobileNav';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {useLayoutEffect, useState} from 'react';
import {useLocation} from 'react-router';
import {useRouteViewport} from '../../../gallery-route-viewport';
import {htmlLang} from '../i18n/core';
import {CopyProvider, useCopy} from '../i18n/provider';
import type {MessageKey} from '../i18n/messages/ro';
import {labelsPath, privacyPath} from '../quorum/navigation';
import {isNavigationSelected, matchMemberRoute, memberNavigation, memberPaths, type MemberPage} from './navigation';
import AssemblyDetailPage from './pages/assembly';
import AssembliesPage from './pages/assemblies';
import CookiesPage from './pages/cookies';
import EarningsPage from './pages/earnings';
import MemberHome from './pages/home';
import JoinPage from './pages/join';
import MemberNotFound from './pages/not-found';
import NotificationsPage from './pages/notifications';
import PrivacyPage from './pages/privacy';
import PrivacyEnPage from './pages/privacy-en';
import ProposalDetailPage from './pages/proposal';
import ProposalNewPage from './pages/proposal-new';
import ProposalsPage from './pages/proposals';
import ReportPage from './pages/report';
import SocietiesPage from './pages/societies';
import PushSettingsPage from './push-settings';
import {MemberSessionProvider, useMemberSession} from './session';
import {LanguageSelect, MemberFooter} from './ui';

const titleKeys: Record<MemberPage['page'], MessageKey> = {
  home: 'app.titleHome',
  societies: 'app.titleSocieties',
  assemblies: 'app.titleAssemblies',
  assembly: 'app.titleAssembly',
  proposals: 'app.titleProposals',
  proposal: 'app.titleProposal',
  proposalNew: 'app.titleProposalNew',
  earnings: 'app.titleEarnings',
  report: 'app.titleReport',
  join: 'app.titleJoin',
  privacy: 'app.titlePrivacy',
  privacyEn: 'app.titlePrivacyEn',
  cookies: 'app.titleCookies',
  push: 'app.titlePush',
  notifications: 'app.titleNotifications',
  notFound: 'app.titleNotFound',
};

export default function MembersApp({pathname}: {pathname: string}) {
  return (
    <MemberSessionProvider>
      <MembersShell pathname={pathname} />
    </MemberSessionProvider>
  );
}

function MembersShell({pathname}: {pathname: string}) {
  const {language} = useMemberSession();
  return (
    <CopyProvider language={language}>
      <MembersShellContent pathname={pathname} />
    </CopyProvider>
  );
}

function MembersShellContent({pathname}: {pathname: string}) {
  const {key} = useLocation();
  const {member, isSignedIn, signOut, language, setLanguage} = useMemberSession();
  const copy = useCopy();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const route = matchMemberRoute(pathname);
  useRouteViewport(`${copy.t(titleKeys[route.page])} · Quorum`);

  useLayoutEffect(() => {
    document.documentElement.lang = htmlLang[language];
  }, [language]);

  useLayoutEffect(() => {
    setIsDrawerOpen(false);
  }, [key]);

  let page;
  switch (route.page) {
    case 'home':
      page = <MemberHome />;
      break;
    case 'societies':
      page = <SocietiesPage />;
      break;
    case 'assemblies':
      page = <AssembliesPage />;
      break;
    case 'assembly':
      page = <AssemblyDetailPage id={route.id} />;
      break;
    case 'proposals':
      page = <ProposalsPage />;
      break;
    case 'proposal':
      page = <ProposalDetailPage id={route.id} />;
      break;
    case 'proposalNew':
      page = <ProposalNewPage />;
      break;
    case 'earnings':
      page = <EarningsPage />;
      break;
    case 'report':
      page = <ReportPage />;
      break;
    case 'join':
      page = <JoinPage />;
      break;
    case 'privacy':
      page = <PrivacyPage />;
      break;
    case 'privacyEn':
      page = <PrivacyEnPage />;
      break;
    case 'cookies':
      page = <CookiesPage />;
      break;
    case 'push':
      page = <PushSettingsPage />;
      break;
    case 'notifications':
      page = <NotificationsPage />;
      break;
    default:
      page = <MemberNotFound />;
  }

  const heading = (
    <SideNavHeading
      heading="Quorum"
      subheading={copy.t('app.workspace')}
      headingHref={memberPaths.home}
      icon={<Icon icon="microphone" size="lg" />}
    />
  );

  const navigation = (
    <SideNavSection title={copy.t('app.navSection')}>
      {memberNavigation.map(item => (
        <SideNavItem
          key={item.path}
          label={copy.t(item.labelKey)}
          icon={item.icon}
          isSelected={isNavigationSelected(pathname, item.path)}
          href={item.path}
        />
      ))}
    </SideNavSection>
  );

  async function handleSignOut() {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await signOut();
    } finally {
      setIsSigningOut(false);
    }
  }

  const footer = (
    <SideNavSection title={copy.t('app.footerSection')} isHeaderHidden>
      {isSignedIn ? (
        <SideNavItem
          label={member?.name ? copy.t('app.accountNamed', {name: member.name}) : copy.t('app.account')}
          icon="check"
          href={memberPaths.join}
          isSelected={route.page === 'join'}
        />
      ) : (
        <SideNavItem
          label={copy.t('common.signIn')}
          icon="check"
          href={memberPaths.join}
          isSelected={route.page === 'join'}
        />
      )}
      {isSignedIn && (
        <SideNavItem
          label={copy.t('app.signOut')}
          icon="close"
          isDisabled={isSigningOut}
          onClick={() => void handleSignOut()}
        />
      )}
      {isSignedIn && <SideNavItem label={copy.t('app.push')} icon="info" href={memberPaths.push} />}
      <SideNavItem
        label={copy.t('app.privacy')}
        icon="info"
        href={privacyPath}
        isSelected={route.page === 'privacy'}
      />
      <SideNavItem label={copy.t('app.labels')} icon="upload" href={labelsPath} />
      <SideNavItem label={copy.t('app.quorumHome')} icon="viewColumns" href="/" />
      <LanguageSelect language={language} onChange={setLanguage} />
    </SideNavSection>
  );

  return (
    <AppShell
      contentPadding={0}
      height="auto"
      mobileNav={{
        isOpen: isDrawerOpen,
        onOpenChange: setIsDrawerOpen,
        content: (
          <MobileNav label={copy.t('app.workspace')} side="start" header={heading}>
            <VStack minHeight="100%" vAlign="between">
              {navigation}
              {footer}
            </VStack>
          </MobileNav>
        ),
      }}
      sideNav={
        <SideNav aria-label={copy.t('app.workspace')} header={heading} footer={footer} collapsible>
          {navigation}
        </SideNav>
      }>
      <Layout
        height="auto"
        contentWidth={1000}
        footer={
          <LayoutFooter hasDivider role="contentinfo" label={copy.t('app.footerInfo')}>
            <MemberFooter />
          </LayoutFooter>
        }
        content={
          <LayoutContent padding={6} isScrollable={false}>
            {page}
          </LayoutContent>
        }
      />
    </AppShell>
  );
}
