import {AppShell} from '@astryxdesign/core/AppShell';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Center} from '@astryxdesign/core/Center';
import {useAnnounce} from '@astryxdesign/core/hooks';
import {Icon} from '@astryxdesign/core/Icon';
import {Layout, LayoutContent, VStack} from '@astryxdesign/core/Layout';
import {MobileNav} from '@astryxdesign/core/MobileNav';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {Spinner} from '@astryxdesign/core/Spinner';
import {useEffect, useLayoutEffect, useState} from 'react';
import {Navigate, useLocation, useNavigate} from 'react-router';
import {signInPath, signInUrl} from '../../../gallery-navigation';
import {useRouteViewport} from '../../../gallery-route-viewport';
import {QuorumContent} from './content';
import {labelsPath, membersPath, quorumWorkspaces, type QuorumWorkspace} from './navigation';

type StudioSession = 'loading' | 'ready' | 'signed-out' | 'error';
const signOutMessage = 'Nu te-am putut deconecta. Încearcă din nou.';

export default function QuorumWorkspacePage({workspace}: {workspace: QuorumWorkspace}) {
  const {pathname, search, hash, key} = useLocation();
  const navigate = useNavigate();
  const announce = useAnnounce();
  const isStudio = workspace === 'labels';
  const {title, section, pages} = quorumWorkspaces[workspace];
  const page = pages.find(item => item.path === pathname) ?? pages[0];
  const [session, setSession] = useState<StudioSession>(isStudio ? 'loading' : 'ready');
  const [attempt, setAttempt] = useState(0);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  useRouteViewport(`${page.label} · ${title} · Quorum`, session === 'loading');

  useLayoutEffect(() => {
    setIsDrawerOpen(false);
  }, [key]);

  useEffect(() => {
    if (!isStudio) return;
    const request = new AbortController();

    async function checkSession() {
      try {
        const response = await fetch('/api/auth/session', {signal: request.signal});
        if (request.signal.aborted) return;
        if (response.status === 204) setSession('ready');
        else setSession(response.status === 401 ? 'signed-out' : 'error');
      } catch {
        if (!request.signal.aborted) setSession('error');
      }
    }

    void checkSession();
    return () => request.abort();
  }, [attempt, isStudio]);

  async function signOut() {
    if (isSigningOut) return;
    setSignOutError(false);
    setIsSigningOut(true);
    try {
      const response = await fetch('/api/auth/logout', {method: 'POST'});
      if (response.ok) {
        void navigate(signInPath, {replace: true});
        return;
      }
    } catch {
      // Show the same recovery message for a network failure.
    }
    setSignOutError(true);
    setIsSigningOut(false);
    announce(signOutMessage, 'assertive');
  }

  if (session === 'signed-out') {
    return <Navigate to={signInUrl(`${pathname}${search}${hash}`)} replace />;
  }

  if (session !== 'ready') {
    return (
      <AppShell>
        <Center padding={6}>
          {session === 'loading' ? <Spinner label="Se deschide studioul…" /> : (
            <Banner
              status="error"
              title="Nu am putut verifica sesiunea"
              endContent={
                <Button label="Încearcă din nou" onClick={() => {
                  setSession('loading');
                  setAttempt(value => value + 1);
                }} />
              }
            />
          )}
        </Center>
      </AppShell>
    );
  }

  const heading = (
    <SideNavHeading
      heading="Quorum"
      subheading={title}
      headingHref={pages[0].path}
      icon={<Icon icon={isStudio ? 'viewColumns' : 'microphone'} size="lg" />}
    />
  );
  const navigation = (
    <SideNavSection title={section}>
      {pages.map(item => (
        <SideNavItem
          key={item.path}
          label={item.label}
          icon={item.icon}
          isSelected={pathname === item.path}
          href={item.path}
        />
      ))}
    </SideNavSection>
  );
  const footer = (
    <SideNavSection title="Alte spații" isHeaderHidden>
      <SideNavItem
        label={isStudio ? 'Spațiul artiștilor' : 'Studio pentru labeluri'}
        icon={isStudio ? 'microphone' : 'upload'}
        href={isStudio ? membersPath : labelsPath}
      />
      <SideNavItem label="Acasă Quorum" icon="viewColumns" href="/" />
      {isStudio && (
        <SideNavItem label="Deconectare" icon="close" isDisabled={isSigningOut} onClick={() => void signOut()} />
      )}
    </SideNavSection>
  );

  return (
    <AppShell
      contentPadding={0}
      banner={signOutError && <Banner status="error" title={signOutMessage} />}
      mobileNav={{
        isOpen: isDrawerOpen,
        onOpenChange: setIsDrawerOpen,
        content: (
          <MobileNav label={title} side="start" header={heading} data-workspace-navigation="">
            <VStack minHeight="100%" vAlign="between">
              {navigation}
              {footer}
            </VStack>
          </MobileNav>
        ),
      }}
      sideNav={
        <SideNav aria-label={title} header={heading} footer={footer} collapsible>
          {navigation}
        </SideNav>
      }>
      <Layout
        contentWidth={1000}
        content={
          <LayoutContent padding={6} isScrollable={false}>
            <QuorumContent workspace={workspace} pathname={pathname} />
          </LayoutContent>
        }
      />
    </AppShell>
  );
}
