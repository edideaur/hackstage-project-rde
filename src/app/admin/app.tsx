import {AppShell} from '@astryxdesign/core/AppShell';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Center} from '@astryxdesign/core/Center';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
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
import {QuorumLogo} from '../quorum/logo';
import {adminAuditPath, adminFeedbackPath, adminPath, adminReviewPath, membersPath} from '../quorum/navigation';
import {usePageEntrance} from '../use-page-entrance';
import AdminAudit from './audit';
import AdminFeedback from './feedback';
import AdminMemberships from './memberships';
import AdminProposals from './proposals';
import AdminReview from './review';
import AdminSecurity, {AdminTwoFactorChallenge, AdminTwoFactorEnrollment} from './security';

const documentsPath = `${adminPath}/documents`;
const proposalsPath = `${adminPath}/proposals`;
const membershipsPath = `${adminPath}/memberships`;
export const adminSecurityPath = `${adminPath}/security`;

const pages = [
  {path: adminPath, label: 'Prezentare', icon: 'viewColumns' as const},
  {path: adminReviewPath, label: 'Revizuire rezumate', icon: 'checkDouble' as const},
  {path: adminFeedbackPath, label: 'Feedback adunări', icon: 'email' as const},
  {path: adminAuditPath, label: 'Jurnal de audit', icon: 'clock' as const},
  {path: documentsPath, label: 'Documente', icon: 'upload' as const},
  {path: proposalsPath, label: 'Propuneri', icon: 'check' as const},
  {path: membershipsPath, label: 'Verificare membri', icon: 'checkDouble' as const},
  {path: adminSecurityPath, label: 'Securitate', icon: 'check' as const},
];

type AdminState =
  | {status: 'loading'}
  | {status: 'signed-out'}
  | {status: 'two-factor-pending'}
  | {status: 'enrollment-required'}
  | {status: 'ready'; user: {id: string; name: string; email: string; twoFactorEnabled?: boolean | null}}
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
  const pageRef = usePageEntrance(state.status === 'ready' ? pathname : state.status);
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
          twoFactorPending?: boolean;
          enrollmentRequired?: boolean;
          user?: {id: string; name: string; email: string; twoFactorEnabled?: boolean | null};
        };
        if (controller.signal.aborted) return;
        if (data.isAdmin && data.user) {
          setState({status: 'ready', user: data.user});
        } else if (data.twoFactorPending) {
          setState({status: 'two-factor-pending'});
        } else if (data.enrollmentRequired) {
          setState({status: 'enrollment-required'});
        } else {
          setState({status: 'signed-out'});
        }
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

  function refresh() {
    setState({status: 'loading'});
    setAttempt(value => value + 1);
  }

  if (state.status === 'signed-out') {
    return <Navigate to={signInUrl(adminPath)} replace />;
  }

  if (state.status === 'two-factor-pending') {
    return <AdminTwoFactorChallenge onVerified={refresh} onSignOut={() => void signOut()} />;
  }

  if (state.status === 'enrollment-required') {
    return (
      <AppShell>
        <Center axis="both" padding={6} minHeight="100%">
          <VStack ref={pageRef} gap={4} width="100%" maxWidth={640}>
            <VStack gap={1} hAlign="start">
              <HStack gap={2} vAlign="center">
                <QuorumLogo />
                <Text type="label" color="accent">Administrare Quorum</Text>
              </HStack>
              <Heading level={1}>Înrolează autentificarea în doi pași</Heading>
              <Text color="secondary">
                Administrarea este închisă până când contul de operator are 2FA. Datele de administrare nu sunt
                accesibile cu parola singură.
              </Text>
            </VStack>
            <AdminTwoFactorEnrollment onEnrolled={refresh} onSignOut={() => void signOut()} />
          </VStack>
        </Center>
      </AppShell>
    );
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
      icon={<QuorumLogo />}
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
  if (pathname === adminSecurityPath) {
    content = <AdminSecurity isEnabled={state.user.twoFactorEnabled === true} onChanged={refresh} />;
  } else if (pathname === adminReviewPath) {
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
    content = <AdminProposals />;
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
            <VStack ref={pageRef} gap={6} width="100%" maxWidth={900} hAlign="start">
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
        status="info"
        title="Autentificarea în doi pași este obligatorie în producție"
        description="Contul de operator cere un cod TOTP sau un cod de recuperare la fiecare autentificare. Starea și codurile de recuperare se administrează din Securitate."
        endContent={<Button label="Deschide securitatea" href={adminSecurityPath} />}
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
