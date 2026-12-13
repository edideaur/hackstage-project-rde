// Copyright (c) Meta Platforms, Inc. and affiliates.

'use client';

import {AppShell} from '@astryxdesign/core/AppShell';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Center} from '@astryxdesign/core/Center';
import {Divider} from '@astryxdesign/core/Divider';
import {useAnnounce} from '@astryxdesign/core/hooks';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useEffect, useState} from 'react';
import {useNavigate} from 'react-router';
import {authClient} from '../../../auth-client';
import {publicGalleryPath} from '../../../gallery-navigation';
import {useRouteViewport} from '../../../gallery-route-viewport';
import {demoPersonas, type DemoPersona} from '../../shared/demo-personas';
import {memberPaths} from '../members/navigation';
import {QuorumLogo} from '../quorum/logo';
import {assembliesPath, membersPath} from '../quorum/navigation';
import {openDemoPersona} from '../royalty/data';
import {usePageEntrance} from '../use-page-entrance';

const loginCopy = {
  gallery: {
    brand: 'Everyday Gallery',
    title: 'Welcome back',
    description: 'Sign in to your gallery workspace.',
    email: 'Email',
    password: 'Password',
    submit: 'Sign in',
    divider: 'Or',
    alternative: 'Browse the public gallery',
    alternativePath: publicGalleryPath,
    missing: 'Enter your email and password.',
    failed: 'Couldn’t sign in. Try again.',
    unavailable: 'Couldn’t reach the gallery. Try again.',
  },
  quorum: {
    brand: 'Quorum',
    title: 'Intră în studio',
    description: 'Autentifică-te în spațiul pentru labeluri.',
    email: 'Adresă de e-mail',
    password: 'Parolă',
    submit: 'Autentificare',
    divider: 'Sau',
    alternative: 'Spațiul gratuit pentru artiști',
    alternativePath: membersPath,
    missing: 'Introdu adresa de e-mail și parola.',
    failed: 'Nu te-am putut autentifica. Încearcă din nou.',
    unavailable: 'Nu ne-am putut conecta la Quorum. Încearcă din nou.',
  },
};

const quorumErrors: Partial<Record<number, string>> = {
  401: 'Verifică adresa de e-mail și parola, apoi încearcă din nou.',
  429: 'Prea multe încercări. Încearcă din nou peste un minut.',
  503: 'Autentificarea în studio nu este configurată. Poți explora spațiul artiștilor.',
};
const galleryErrors: Partial<Record<number, string>> = {
  401: 'Check your email and password, then try again.',
  429: 'Too many sign-in attempts. Try again in a minute.',
  503: 'Sign-in isn’t configured. Browse the public gallery or contact the operator.',
};

const demoLabels: Record<DemoPersona, string> = {
  member: 'Intră ca membru demo',
  artist: 'Artist · Nova Lune',
  label: 'Casă de discuri · Lumen',
  publisher: 'Editor muzical',
  analyst: 'Analist · Lumen',
  proposer: 'Membru propunător',
};

export default function LoginCard({destination, isGalleryLogin}: {
  destination: string;
  isGalleryLogin: boolean;
}) {
  const copy = isGalleryLogin ? loginCopy.gallery : loginCopy.quorum;
  const pageRef = usePageEntrance();
  const navigate = useNavigate();
  const announce = useAnnounce();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [showOperatorDemo, setShowOperatorDemo] = useState(false);
  const [demo, setDemo] = useState<{
    enabled: boolean;
    admin?: {email: string; password: string};
    member: {name: string; societies: string[]};
    hasPersonas?: boolean;
    operatorReview?: {title: string; summary: string; source: string}[];
  } | null>(null);
  useRouteViewport(`${copy.submit} · ${copy.brand}`);

  useEffect(() => {
    if (isGalleryLogin) return;
    let active = true;
    fetch('/api/demo/accounts', {credentials: 'same-origin', cache: 'no-store'})
      .then(response => (response.ok ? response.json() : null))
      .then(data => {
        if (active && data?.enabled) setDemo(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isGalleryLogin]);

  useEffect(() => {
    const request = new AbortController();

    async function checkSession() {
      try {
        const {data} = await authClient.getSession({fetchOptions: {signal: request.signal}});
        if (data && !request.signal.aborted) {
          void navigate(destination, {replace: true});
        }
      } catch {
        // The form still works if the session check could not complete.
      }
    }

    void checkSession();
    return () => request.abort();
  }, [destination, navigate]);

  function showSignInError(error: string) {
    setMessage(error);
    announce(error, 'assertive');
  }

  async function signIn() {
    if (isSigningIn) return;
    if (!email.trim() || !password) {
      showSignInError(copy.missing);
      return;
    }

    setMessage('');
    setIsSigningIn(true);
    try {
      const {error} = await authClient.signIn.email({email: email.trim(), password});
      if (!error) {
        void navigate(destination, {replace: true});
        return;
      }

      const errors = isGalleryLogin ? galleryErrors : quorumErrors;
      showSignInError(errors[error.status] ?? copy.failed);
    } catch {
      showSignInError(copy.unavailable);
    }
    setIsSigningIn(false);
  }

  async function signInAsDemoAdmin() {
    if (!demo?.admin || isSigningIn) return;
    setMessage('');
    setIsSigningIn(true);
    try {
      const {error} = await authClient.signIn.email({
        email: demo.admin.email,
        password: demo.admin.password,
      });
      if (!error) {
        void navigate(destination, {replace: true});
        return;
      }
      showSignInError(quorumErrors[error.status] ?? copy.failed);
    } catch {
      showSignInError(copy.unavailable);
    }
    setIsSigningIn(false);
  }

  async function signInAsDemoMember(persona: DemoPersona) {
    if (!demo || isSigningIn) return;
    setMessage('');
    setIsSigningIn(true);
    try {
      if (demo.hasPersonas) {
        await openDemoPersona(persona, 'ro');
        return;
      }
      const response = await fetch('/api/member/session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          name: demo.member.name,
          consent: true,
          societies: demo.member.societies,
          memberNumbers: {},
        }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        showSignInError(data?.message ?? copy.failed);
        setIsSigningIn(false);
        return;
      }
      window.location.assign(membersPath);
    } catch {
      showSignInError(copy.unavailable);
      setIsSigningIn(false);
    }
  }

  return (
    <AppShell>
      <Center axis="both" padding={6} minHeight="100%">
        <VStack ref={pageRef} gap={4} hAlign="center" width="100%" maxWidth={400}>
          <VStack gap={2} hAlign="center">
            <QuorumLogo />
            <Text type="body" weight="bold" size="lg">{copy.brand}</Text>
          </VStack>
          <Card data-login-card="" variant="transparent" padding={8} width="100%">
            <VStack
              as="form"
              gap={4}
              hAlign="stretch"
              onSubmit={event => {
                event.preventDefault();
                void signIn();
              }}>
              <VStack gap={1} hAlign="center">
                <Heading level={1} justify="center">{copy.title}</Heading>
                <Text color="secondary" justify="center">
                  {copy.description}
                </Text>
              </VStack>
              {demo?.enabled && (
                <VStack gap={3}>
                  <Text type="label" color="accent">Demonstrație · date sintetice · fără parolă</Text>
                  <HStack gap={2} wrap="wrap">
                    {(demo.hasPersonas ? demoPersonas : ['member'] as const).map(persona => (
                      <Button key={persona} label={demoLabels[persona]}
                        variant={persona === 'member' ? 'primary' : 'secondary'}
                        onClick={() => void signInAsDemoMember(persona)} isDisabled={isSigningIn} />
                    ))}
                    {demo.hasPersonas && <Button label="Vizitator · fără cont" href={memberPaths.moneyDemo} />}
                    <Button label={demo.admin ? 'Intră ca operator demo' : 'Deschide demo operator'}
                      onClick={demo.admin ? () => void signInAsDemoAdmin() : () => setShowOperatorDemo(value => !value)}
                      aria-expanded={demo.admin ? undefined : showOperatorDemo} isDisabled={isSigningIn} />
                  </HStack>
                  {showOperatorDemo && !demo.admin && (
                    <Card padding={4}>
                      <VStack gap={3} hAlign="start">
                        <Heading level={2}>Demo operator · doar citire</Heading>
                        <Text>Exemplu de coadă de revizuire, cu rezumate aprobate pe baza politicii publice UPFR.</Text>
                        {demo.operatorReview && <List hasDividers>
                          {demo.operatorReview.map(item => <ListItem key={item.title}
                            label={<Text weight="semibold">{item.title}</Text>}
                            description={<VStack gap={1}>
                              <Text>{item.summary}</Text>
                              <Text color="secondary">{item.source}</Text>
                            </VStack>} />)}
                        </List>}
                        <Button label="Vezi rezumatele și citatele" href={`${assembliesPath}/upfr-aga-2026`} />
                      </VStack>
                    </Card>
                  )}
                  <Divider label="Autentificare operator" />
                </VStack>
              )}
              <VStack gap={2}>
                <TextInput
                  label={copy.email}
                  type="email"
                  htmlName="email"
                  autoComplete="username"
                  placeholder="name@example.com"
                  value={email}
                  onChange={setEmail}
                  isRequired
                  size="lg"
                />
                <TextInput
                  label={copy.password}
                  type="password"
                  htmlName="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={setPassword}
                  isRequired
                  size="lg"
                />
              </VStack>
              {message && <Banner status="error" title={message} />}
              <Button
                label={copy.submit}
                type="submit"
                variant="primary"
                size="lg"
                isLoading={isSigningIn}
              />
              <Divider label={copy.divider} />
              <Button label={copy.alternative} size="lg" href={copy.alternativePath} />
            </VStack>
          </Card>
        </VStack>
      </Center>
    </AppShell>
  );
}
