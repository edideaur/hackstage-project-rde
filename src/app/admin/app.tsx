import {AppShell} from '@astryxdesign/core/AppShell';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Center} from '@astryxdesign/core/Center';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, Layout, LayoutContent, VStack} from '@astryxdesign/core/Layout';
import {MobileNav} from '@astryxdesign/core/MobileNav';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Heading, Text} from '@astryxdesign/core/Text';
import {useEffect, useLayoutEffect, useState} from 'react';
import {Navigate, useLocation, useNavigate} from 'react-router';
import {authClient} from '../../../auth-client';
import {signInUrl} from '../../../gallery-navigation';
import {useRouteViewport} from '../../../gallery-route-viewport';
import {adminAuditPath, adminFeedbackPath, adminPath, adminReviewPath, membersPath} from '../quorum/navigation';
import AdminAudit from './audit';
import AdminFeedback from './feedback';
import AdminMemberships from './memberships';
import AdminReview from './review';

const documentsPath = `${adminPath}/documents`;
const proposalsPath = `${adminPath}/proposals`;
const membershipsPath = `${adminPath}/memberships`;

const pages = [
  {path: adminPath, label: 'Prezentare', icon: 'viewColumns' as const},
  {path: adminReviewPath, label: 'Revizuire rezumate', icon: 'checkDouble' as const},
  {path: adminFeedbackPath, label: 'Feedback adunări', icon: 'email' as const},
  {path: adminAuditPath, label: 'Jurnal de audit', icon: 'clock' as const},
  {path: documentsPath, label: 'Documente', icon: 'upload' as const},
  {path: proposalsPath, label: 'Propuneri', icon: 'check' as const},
  {path: membershipsPath, label: 'Verificare membri', icon: 'checkDouble' as const},
];

type AdminState =
  | {status: 'loading'}
  | {status: 'signed-out'}
  | {status: 'ready'; user: {id: string; name: string; email: string}}
  | {status: 'error'};

type Overview = {
  admin: {id: string; name: string; email: string};
  societies: number;
  assemblies: number;
  documents: number;
  proposals: number;
  summaries: Record<string, number>;
};

export default function AdminApp({pathname}: {pathname: string}) {
  const {key} = useLocation();
  const navigate = useNavigate();
  const [state, setState] = useState<AdminState>({status: 'loading'});
  const [attempt, setAttempt] = useState(0);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const page = pages.find(item => item.path === pathname) ?? pages[0];
  useRouteViewport(`${page.label} · Administrare Quorum`, state.status === 'loading');

  useLayoutEffect(() => {
    setIsDrawerOpen(false);
  }, [key]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/session', {credentials: 'same-origin', signal: controller.signal})
      .then(async response => {
        if (!response.ok) throw new Error('session');
        const data = await response.json() as {
          isAdmin: boolean;
          user?: {id: string; name: string; email: string};
        };
        if (controller.signal.aborted) return;
        setState(data.isAdmin && data.user ? {status: 'ready', user: data.user} : {status: 'signed-out'});
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({status: 'error'});
      });
    return () => controller.abort();
  }, [attempt]);

  async function signOut() {
    await authClient.signOut().catch(() => undefined);
    void navigate(signInUrl(adminPath), {replace: true});
  }

  if (state.status === 'signed-out') {
    return <Navigate to={signInUrl(adminPath)} replace />;
  }

  if (state.status === 'loading' || state.status === 'error') {
    return (
      <AppShell>
        <Center padding={6}>
          {state.status === 'loading' ? <Spinner label="Se deschide administrarea…" /> : (
            <Banner
              status="error"
              title="Nu am putut verifica sesiunea de administrare"
              endContent={<Button label="Încearcă din nou" onClick={() => {
                setState({status: 'loading'});
                setAttempt(value => value + 1);
              }} />}
            />
          )}
        </Center>
      </AppShell>
    );
  }

  const heading = (
    <SideNavHeading
      heading="Quorum"
      subheading="Administrare"
      headingHref={adminPath}
      icon={<Icon icon="wrench" size="lg" />}
    />
  );

  const navigation = (
    <SideNavSection title="Echipa Quorum">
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
    <SideNavSection title="Cont" isHeaderHidden>
      <SideNavItem label={state.user.name} icon="check" isDisabled />
      <SideNavItem label="Spațiul artiștilor" icon="microphone" href={membersPath} />
      <SideNavItem label="Deconectare" icon="close" onClick={() => void signOut()} />
    </SideNavSection>
  );

  let content;
  if (pathname === adminReviewPath) {
    content = <AdminReview />;
  } else if (pathname === adminFeedbackPath) {
    content = <AdminFeedback />;
  } else if (pathname === adminAuditPath) {
    content = <AdminAudit />;
  } else if (pathname === membershipsPath) {
    content = <AdminMemberships />;
  } else if (pathname === documentsPath) {
    content = (
      <EmptyState
        headingLevel={1}
        icon="upload"
        title="Documente"
        description="Încărcarea și reindexarea documentelor societăților va apărea aici."
      />
    );
  } else if (pathname === proposalsPath) {
    content = (
      <EmptyState
        headingLevel={1}
        icon="check"
        title="Propuneri"
        description="Moderarea propunerilor membrilor va apărea aici."
      />
    );
  } else {
    content = <AdminOverview />;
  }

  return (
    <AppShell
      contentPadding={0}
      height="auto"
      mobileNav={{
        isOpen: isDrawerOpen,
        onOpenChange: setIsDrawerOpen,
        content: (
          <MobileNav label="Administrare Quorum" side="start" header={heading}>
            <VStack minHeight="100%" vAlign="between">
              {navigation}
              {footer}
            </VStack>
          </MobileNav>
        ),
      }}
      sideNav={
        <SideNav aria-label="Administrare Quorum" header={heading} footer={footer} collapsible>
          {navigation}
        </SideNav>
      }>
      <Layout
        height="auto"
        contentWidth={1000}
        content={
          <LayoutContent padding={6} isScrollable={false}>
            <VStack gap={6} width="100%" maxWidth={900} hAlign="start">
              {content}
            </VStack>
          </LayoutContent>
        }
      />
    </AppShell>
  );
}

function AdminOverview() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/admin/overview', {credentials: 'same-origin'})
      .then(async response => {
        if (!response.ok) throw new Error('overview');
        setOverview(await response.json() as Overview);
      })
      .catch(() => setError('Nu am putut încărca datele de administrare.'));
  }, []);

  return (
    <>
      <VStack gap={2} hAlign="start">
        <Text type="label" color="accent">Administrare Quorum</Text>
        <Heading level={1} type="display-2">Ce este publicat astăzi.</Heading>
        <Text as="p" color="secondary">
          Numai rezumatele aprobate apar în spațiul artiștilor. Fiecare modificare de administrare va fi în audit log.
        </Text>
      </VStack>

      <Banner
        status="warning"
        title="2FA obligatoriu înainte de beta"
        description="Contul de administrator folosește acum email și parolă. Înainte de date reale, activăm autentificarea în doi pași și o impunem pentru toate conturile de echipă."
      />

      {error && <Banner status="error" title={error} />}

      {overview ? (
        <>
          <Grid columns={{minWidth: 200, max: 4, repeat: 'fit'}} gap={4} width="100%">
            <Card padding={5}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Documente</Text>
                <Text size="3xl" weight="semibold">{overview.documents}</Text>
              </VStack>
            </Card>
            <Card padding={5}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Rezumate aprobate</Text>
                <Text size="3xl" weight="semibold">{overview.summaries.approved ?? 0}</Text>
              </VStack>
            </Card>
            <Card padding={5}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Propuneri</Text>
                <Text size="3xl" weight="semibold">{overview.proposals}</Text>
              </VStack>
            </Card>
            <Card padding={5}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Adunări</Text>
                <Text size="3xl" weight="semibold">{overview.assemblies}</Text>
              </VStack>
            </Card>
          </Grid>
          <Card padding={6}>
            <HStack gap={4} wrap="wrap" hAlign="between" vAlign="center">
              <VStack gap={1} hAlign="start">
                <Text weight="semibold">Conectat ca {overview.admin.name}</Text>
                <Text color="secondary">{overview.admin.email}</Text>
              </VStack>
              <Text type="label" color="secondary">Acces protejat pe server, nu doar în interfață.</Text>
            </HStack>
          </Card>
        </>
      ) : !error ? (
        <Spinner label="Se încarcă datele…" />
      ) : null}
    </>
  );
}
