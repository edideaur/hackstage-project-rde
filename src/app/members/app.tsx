import {AppShell} from '@astryxdesign/core/AppShell';
import {Icon} from '@astryxdesign/core/Icon';
import {Layout, LayoutContent, LayoutFooter, VStack} from '@astryxdesign/core/Layout';
import {MobileNav} from '@astryxdesign/core/MobileNav';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {useLayoutEffect, useState} from 'react';
import {useLocation} from 'react-router';
import {useRouteViewport} from '../../../gallery-route-viewport';
import {labelsPath, privacyPath} from '../quorum/navigation';
import {isNavigationSelected, matchMemberRoute, memberNavigation, memberPaths} from './navigation';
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
import {MemberFooter} from './ui';

const titles: Record<string, string> = {
  home: 'Acasă',
  societies: 'Societăți',
  assemblies: 'Adunări generale',
  assembly: 'Agendă',
  proposals: 'Propuneri',
  proposal: 'Propunere',
  proposalNew: 'Propune',
  earnings: 'Drepturi și plăți',
  report: 'Participare',
  join: 'Intră în cont',
  privacy: 'Confidențialitate',
  privacyEn: 'Privacy notice (EN)',
  cookies: 'Cookie-uri',
  push: 'Notificări pe telefon',
  notifications: 'Notificări',
  notFound: 'Pagina nu există',
};

export default function MembersApp({pathname}: {pathname: string}) {
  return (
    <MemberSessionProvider>
      <MembersShell pathname={pathname} />
    </MemberSessionProvider>
  );
}

function MembersShell({pathname}: {pathname: string}) {
  const {key} = useLocation();
  const {member, isSignedIn, signOut} = useMemberSession();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const route = matchMemberRoute(pathname);
  useRouteViewport(`${titles[route.page]} · Quorum`);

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
      subheading="Spațiul artiștilor"
      headingHref={memberPaths.home}
      icon={<Icon icon="microphone" size="lg" />}
    />
  );

  const navigation = (
    <SideNavSection title="Participare și drepturi">
      {memberNavigation.map(item => (
        <SideNavItem
          key={item.path}
          label={item.label}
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
    <SideNavSection title="Cont și informații" isHeaderHidden>
      {isSignedIn ? (
        <SideNavItem
          label={member?.name ? `Contul lui ${member.name}` : 'Contul meu'}
          icon="check"
          href={memberPaths.join}
          isSelected={route.page === 'join'}
        />
      ) : (
        <SideNavItem
          label="Intră în cont"
          icon="check"
          href={memberPaths.join}
          isSelected={route.page === 'join'}
        />
      )}
      {isSignedIn && (
        <SideNavItem
          label="Deconectare"
          icon="close"
          isDisabled={isSigningOut}
          onClick={() => void handleSignOut()}
        />
      )}
      {isSignedIn && <SideNavItem label="Notificări pe telefon" icon="info" href={memberPaths.push} />}
      <SideNavItem
        label="Confidențialitate"
        icon="info"
        href={privacyPath}
        isSelected={route.page === 'privacy'}
      />
      <SideNavItem label="Studio pentru labeluri" icon="upload" href={labelsPath} />
      <SideNavItem label="Acasă Quorum" icon="viewColumns" href="/" />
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
          <MobileNav label="Spațiul artiștilor" side="start" header={heading}>
            <VStack minHeight="100%" vAlign="between">
              {navigation}
              {footer}
            </VStack>
          </MobileNav>
        ),
      }}
      sideNav={
        <SideNav aria-label="Spațiul artiștilor" header={heading} footer={footer} collapsible>
          {navigation}
        </SideNav>
      }>
      <Layout
        height="auto"
        contentWidth={1000}
        footer={
          <LayoutFooter hasDivider role="contentinfo" label="Informații despre prototip">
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
