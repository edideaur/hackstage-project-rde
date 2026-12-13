import {AppShell} from '@astryxdesign/core/AppShell';
import {Button} from '@astryxdesign/core/Button';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {HStack, Layout, LayoutContent, LayoutFooter, LayoutHeader, VStack} from '@astryxdesign/core/Layout';
import {MobileNav} from '@astryxdesign/core/MobileNav';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {useLayoutEffect, useState} from 'react';
import {useLocation, useNavigationType} from 'react-router';
import {useRouteViewport} from '../../../gallery-route-viewport';
import {QuorumLogo} from '../quorum/logo';
import {htmlLang} from '../i18n/core';
import {CopyProvider, useCopy} from '../i18n/provider';
import type {MessageKey} from '../i18n/messages/ro';
import {labelsPath, privacyPath} from '../quorum/navigation';
import {isNavigationSelected, matchMemberRoute, memberNavigation, memberPaths, moneyNavigation, type MemberPage} from './navigation';
import MoneyApp from '../royalty/app';
import GuestMoneyPreview from '../royalty/guest';
import DemoOperator from '../royalty/demo-operator';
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
  civicHome: 'app.titleHome',
  songs: 'money.songs',
  song: 'money.work',
  issues: 'money.issues',
  moneySettings: 'money.settings',
  moneySources: 'money.sources',
  moneyDemo: 'money.preview',
  demoOperator: 'money.operator',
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
  const {key, hash} = useLocation();
  const navigationType = useNavigationType();
  const {member, isSignedIn, isLoading, signOut, language, setLanguage} = useMemberSession();
  const copy = useCopy();
  const isMobile = useMediaQuery('(max-width: 48rem)');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const route = matchMemberRoute(pathname);
  useRouteViewport(`${copy.t(route.page === 'home' && isSignedIn ? 'money.title' : titleKeys[route.page])} · Quorum`);

  useLayoutEffect(() => {
    document.documentElement.lang = htmlLang[language];
  }, [language]);

  useLayoutEffect(() => {
    setIsDrawerOpen(false);
  }, [key]);

  useLayoutEffect(() => {
    if (navigationType !== 'POP' && !hash) window.scrollTo(0, 0);
  }, [key, hash, navigationType]);

  let page;
  switch (route.page) {
    case 'home':
      page = isSignedIn || isLoading ? <MoneyApp view="home" /> : <MemberHome />;
      break;
    case 'civicHome':
      page = <MemberHome />;
      break;
    case 'songs':
    case 'issues':
      page = <MoneyApp view={route.page} />;
      break;
    case 'song':
      page = <MoneyApp view="song" songId={route.id} />;
      break;
    case 'moneySettings':
    case 'moneySources':
      page = <MoneyApp view={route.page === 'moneySettings' ? 'settings' : 'sources'} />;
      break;
    case 'moneyDemo':
      page = <GuestMoneyPreview songId={route.songId} sources={route.sources} />;
      break;
    case 'demoOperator':
      page = <DemoOperator key={member?.id} />;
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
      icon={<QuorumLogo />}
    />
  );

  const navigation = (
    <SideNavSection title={copy.t('app.navSection')}>
      {(isSignedIn ? [
        ...moneyNavigation, ...memberNavigation.filter(item => !moneyNavigation.some(primary => primary.path === item.path)),
      ] : memberNavigation).map(item => (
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
        header={isSignedIn ? <LayoutHeader hasDivider>
          <HStack gap={2} hAlign="end" wrap="wrap">
            <Button label={copy.t('money.openSettings')} href={memberPaths.moneySettings} size="sm" variant="ghost" />
            <Button label={copy.t('app.account')} href={memberPaths.join} size="sm" variant="ghost" />
          </HStack>
        </LayoutHeader> : undefined}
        footer={
          <LayoutFooter hasDivider role="contentinfo" label={copy.t('app.footerInfo')}>
            {isMobile && isSignedIn && <HStack as="nav" aria-label={copy.t('app.navSection')} hAlign="between" vAlign="center"
              width="100%" style={{
                position: 'fixed', insetInline: 0, bottom: 0, zIndex: 5, background: 'var(--color-background-body)',
                borderTop: 'thin solid var(--color-border)', paddingBlockEnd: 'env(safe-area-inset-bottom)',
              }}>
              {moneyNavigation.map(item => <Button key={item.path} label={copy.t(item.labelKey)}
                href={item.path} size="sm" variant={isNavigationSelected(pathname, item.path) ? 'primary' : 'ghost'}
                aria-current={isNavigationSelected(pathname, item.path) ? 'page' : undefined} />)}
            </HStack>}
            <VStack style={isMobile && isSignedIn ? {paddingBlockEnd: 'calc(var(--spacing-10) + env(safe-area-inset-bottom))'} : undefined}>
              <MemberFooter />
            </VStack>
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
