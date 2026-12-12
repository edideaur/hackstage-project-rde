import {AppShell} from '@astryxdesign/core/AppShell';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Center} from '@astryxdesign/core/Center';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {CodeBlock} from '@astryxdesign/core/CodeBlock';
import {Divider} from '@astryxdesign/core/Divider';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useState} from 'react';
import {useRouteViewport} from '../../../gallery-route-viewport';
import {QuorumLogo} from '../quorum/logo';
import {usePageEntrance} from '../use-page-entrance';

type AuthReply = {ok: boolean; status: number; data: Record<string, unknown>};

async function authPost(path: string, body: Record<string, unknown>): Promise<AuthReply> {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  return {ok: response.ok, status: response.status, data};
}

function replyMessage(reply: AuthReply, fallback: string) {
  if (reply.status === 429) {
    return 'Prea multe încercări. Contul este blocat temporar; încearcă din nou mai târziu.';
  }
  const code = typeof reply.data.code === 'string' ? reply.data.code : '';
  switch (code) {
    case 'INVALID_CODE':
      return 'Codul nu este corect. Verifică ora telefonului și încearcă din nou.';
    case 'INVALID_BACKUP_CODE':
      return 'Codul de recuperare nu este valid sau a fost deja folosit.';
    case 'INVALID_PASSWORD':
      return 'Parola nu este corectă.';
    case 'TOTP_ALREADY_ENABLED':
      return 'Autentificarea în doi pași este deja activă. Dezactivează-o mai întâi.';
    case 'ACCOUNT_TEMPORARILY_LOCKED':
    case 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE':
      return 'Prea multe încercări. Autentifică-te din nou și încearcă mai târziu.';
    case 'INVALID_TWO_FACTOR_COOKIE':
      return 'Verificarea a expirat. Autentifică-te din nou.';
    default:
      return fallback;
  }
}

function totpSecret(uri: string) {
  try {
    return new URL(uri).searchParams.get('secret') ?? '';
  } catch {
    return '';
  }
}

export function AdminTwoFactorChallenge({onVerified, onSignOut}: {
  onVerified: () => void;
  onSignOut: () => void;
}) {
  const [code, setCode] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<'totp' | 'backup' | ''>('');
  useRouteViewport('Verificare în doi pași · Administrare Quorum');
  const pageRef = usePageEntrance();

  async function submit(kind: 'totp' | 'backup') {
    if (busy) return;
    const value = (kind === 'totp' ? code : backupCode).trim();
    if (!value) {
      setMessage(kind === 'totp' ? 'Introdu codul de șase cifre.' : 'Introdu un cod de recuperare.');
      return;
    }
    setMessage('');
    setBusy(kind);
    const reply = await authPost(
      kind === 'totp' ? '/api/auth/two-factor/verify-totp' : '/api/auth/two-factor/verify-backup-code',
      {code: value},
    ).catch(() => null);
    setBusy('');
    if (!reply) {
      setMessage('Nu ne-am putut conecta la Quorum. Încearcă din nou.');
      return;
    }
    if (!reply.ok) {
      setMessage(replyMessage(reply, 'Codul nu a putut fi verificat. Încearcă din nou.'));
      return;
    }
    onVerified();
  }

  return (
    <AppShell>
      <Center axis="both" padding={6} minHeight="100%">
        <VStack ref={pageRef} gap={4} width="100%" maxWidth={440}>
          <VStack gap={2} hAlign="center">
            <QuorumLogo />
            <Text type="label" color="accent">Administrare Quorum</Text>
            <Heading level={1} justify="center">Verificare în doi pași</Heading>
            <Text color="secondary" justify="center">
              Parola a fost acceptată. Introdu codul din aplicația de autentificare pentru a deschide administrarea.
            </Text>
          </VStack>
          <Card padding={6}>
            <VStack
              as="form"
              gap={4}
              hAlign="stretch"
              onSubmit={event => {
                event.preventDefault();
                void submit('totp');
              }}>
              <TextInput
                label="Cod din aplicația de autentificare"
                description="Șase cifre, se schimbă la fiecare 30 de secunde."
                value={code}
                onChange={setCode}
                inputMode="numeric"
                autoComplete="one-time-code"
                isRequired
                size="lg"
                hasAutoFocus
              />
              {message && <Banner status="error" title={message} />}
              <Button
                label="Continuă în administrare"
                type="submit"
                variant="primary"
                size="lg"
                isLoading={busy === 'totp'}
              />
            </VStack>
            <VStack gap={4} hAlign="stretch">
              <Divider label="Sau folosește un cod de recuperare" />
              <VStack
                as="form"
                gap={3}
                hAlign="stretch"
                onSubmit={event => {
                  event.preventDefault();
                  void submit('backup');
                }}>
                <TextInput
                  label="Cod de recuperare"
                  description="Fiecare cod funcționează o singură dată."
                  value={backupCode}
                  onChange={setBackupCode}
                  autoComplete="one-time-code"
                  isRequired
                />
                <Button
                  label="Verifică codul de recuperare"
                  type="submit"
                  isLoading={busy === 'backup'}
                />
              </VStack>
            </VStack>
          </Card>
          <Button label="Deconectare" variant="ghost" onClick={onSignOut} />
        </VStack>
      </Center>
    </AppShell>
  );
}

export function AdminTwoFactorEnrollment({onEnrolled, onSignOut}: {
  onEnrolled: () => void;
  onSignOut?: () => void;
}) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [uri, setUri] = useState('');
  const [secret, setSecret] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [hasSavedCodes, setHasSavedCodes] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<'enable' | 'verify' | ''>('');

  async function enable() {
    if (busy) return;
    if (!password) {
      setMessage('Introdu parola contului pentru a începe înrolarea.');
      return;
    }
    setMessage('');
    setBusy('enable');
    const reply = await authPost('/api/auth/two-factor/enable', {password, method: 'totp'}).catch(() => null);
    setBusy('');
    if (!reply) {
      setMessage('Nu ne-am putut conecta la Quorum. Încearcă din nou.');
      return;
    }
    if (!reply.ok) {
      setMessage(replyMessage(reply, 'Înrolarea nu a putut fi începută. Încearcă din nou.'));
      return;
    }
    const nextUri = typeof reply.data.totpURI === 'string' ? reply.data.totpURI : '';
    const codes = Array.isArray(reply.data.backupCodes)
      ? reply.data.backupCodes.filter((item): item is string => typeof item === 'string')
      : [];
    if (!nextUri || codes.length === 0) {
      setMessage('Răspunsul de înrolare este incomplet. Încearcă din nou.');
      return;
    }
    setUri(nextUri);
    setSecret(totpSecret(nextUri));
    setBackupCodes(codes);
    setPassword('');
  }

  async function verify() {
    if (busy) return;
    if (!hasSavedCodes) {
      setMessage('Bifează că ai salvat codurile de recuperare înainte de a continua.');
      return;
    }
    if (!/^\d{6}$/.test(code.trim())) {
      setMessage('Introdu codul de șase cifre din aplicația de autentificare.');
      return;
    }
    setMessage('');
    setBusy('verify');
    const reply = await authPost('/api/auth/two-factor/verify-totp', {code: code.trim()}).catch(() => null);
    setBusy('');
    if (!reply) {
      setMessage('Nu ne-am putut conecta la Quorum. Încearcă din nou.');
      return;
    }
    if (!reply.ok) {
      setMessage(replyMessage(reply, 'Codul nu a putut fi verificat. Încearcă din nou.'));
      return;
    }
    setBackupCodes([]);
    setCode('');
    onEnrolled();
  }

  if (uri) {
    return (
      <VStack gap={4} hAlign="stretch">
        <Banner
          status="warning"
          title="Salvează codurile de recuperare offline"
          description="Codurile se afișează o singură dată. Tipărește-le sau păstrează-le într-un manager de parole; fiecare cod funcționează o singură dată."
        />
        <Card padding={6}>
          <VStack gap={4} hAlign="stretch">
            <VStack gap={1} hAlign="start">
              <Text weight="semibold">1. Adaugă contul în aplicația de autentificare</Text>
              <Text color="secondary">
                Scanează codul din aplicație sau introdu manual URI-ul ori secretul de mai jos.
              </Text>
            </VStack>
            <CodeBlock code={uri} title="URI otpauth" language="plaintext" isWrapped width="100%" />
            <CodeBlock code={secret} title="Secret TOTP" language="plaintext" width="100%" />
            <VStack gap={1} hAlign="start">
              <Text weight="semibold">2. Coduri de recuperare</Text>
              <Text color="secondary">Păstrează-le separat de telefon. Nu le trimite pe e-mail sau chat.</Text>
            </VStack>
            <CodeBlock code={backupCodes.join('\n')} title="Coduri de recuperare" language="plaintext" width="100%" />
            <CheckboxInput
              label="Am salvat codurile de recuperare offline."
              value={hasSavedCodes}
              onChange={setHasSavedCodes}
            />
            <VStack
              as="form"
              gap={3}
              hAlign="stretch"
              onSubmit={event => {
                event.preventDefault();
                void verify();
              }}>
              <TextInput
                label="3. Cod din aplicația de autentificare"
                value={code}
                onChange={setCode}
                inputMode="numeric"
                autoComplete="one-time-code"
                isRequired
              />
              {message && <Banner status="error" title={message} />}
              <Button
                label="Verifică și activează 2FA"
                type="submit"
                variant="primary"
                isLoading={busy === 'verify'}
              />
            </VStack>
          </VStack>
        </Card>
        {onSignOut && <Button label="Deconectare" variant="ghost" onClick={onSignOut} />}
      </VStack>
    );
  }

  return (
    <Card padding={6}>
      <VStack
        as="form"
        gap={4}
        hAlign="stretch"
        onSubmit={event => {
          event.preventDefault();
          void enable();
        }}>
        <VStack gap={1} hAlign="start">
          <Heading level={2}>Activează autentificarea în doi pași</Heading>
          <Text color="secondary">
            Contul de operator trebuie să aibă 2FA înainte de a intra în administrare. Vei avea nevoie de o aplicație
            TOTP (de exemplu Authenticator) și de parola contului.
          </Text>
        </VStack>
        <Banner
          status="info"
          title="Ce urmează"
          description="Îți arătăm un secret TOTP o singură dată, zece coduri de recuperare și apoi confirmi cu un cod din aplicație."
        />
        <TextInput
          label="Parola contului"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          isRequired
        />
        {message && <Banner status="error" title={message} />}
        <Button
          label="Începe înrolarea"
          type="submit"
          variant="primary"
          isLoading={busy === 'enable'}
        />
      </VStack>
      {onSignOut && (
        <HStack gap={2} hAlign="end">
          <Button label="Deconectare" variant="ghost" onClick={onSignOut} />
        </HStack>
      )}
    </Card>
  );
}

export default function AdminSecurity({isEnabled, onChanged}: {
  isEnabled: boolean;
  onChanged: () => void;
}) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [newCodes, setNewCodes] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<'generate' | 'disable' | ''>('');

  async function generateCodes() {
    if (busy) return;
    if (!password) {
      setMessage('Introdu parola contului pentru a genera coduri noi.');
      return;
    }
    setMessage('');
    setNotice('');
    setBusy('generate');
    const reply = await authPost('/api/auth/two-factor/generate-backup-codes', {password}).catch(() => null);
    setBusy('');
    if (!reply) {
      setMessage('Nu ne-am putut conecta la Quorum. Încearcă din nou.');
      return;
    }
    if (!reply.ok) {
      setMessage(replyMessage(reply, 'Codurile de recuperare nu au putut fi generate.'));
      return;
    }
    const codes = Array.isArray(reply.data.backupCodes)
      ? reply.data.backupCodes.filter((item): item is string => typeof item === 'string')
      : [];
    if (codes.length === 0) {
      setMessage('Răspunsul nu conține coduri de recuperare. Încearcă din nou.');
      return;
    }
    setNewCodes(codes);
    setPassword('');
    setNotice('Codurile vechi nu mai funcționează. Salvează-le pe cele noi offline.');
  }

  async function disable() {
    if (busy) return;
    if (!password) {
      setMessage('Introdu parola contului.');
      return;
    }
    if (!/^\d{6}$/.test(code.trim())) {
      setMessage('Introdu codul curent de șase cifre din aplicația de autentificare.');
      return;
    }
    setMessage('');
    setNotice('');
    setBusy('disable');
    const reply = await authPost('/api/auth/two-factor/disable', {password, code: code.trim()}).catch(() => null);
    setBusy('');
    if (!reply) {
      setMessage('Nu ne-am putut conecta la Quorum. Încearcă din nou.');
      return;
    }
    if (!reply.ok) {
      setMessage(replyMessage(reply, '2FA nu a putut fi dezactivat.'));
      return;
    }
    setPassword('');
    setCode('');
    setNewCodes([]);
    onChanged();
  }

  if (!isEnabled) {
    return <AdminTwoFactorEnrollment onEnrolled={onChanged} />;
  }

  return (
    <VStack gap={4} hAlign="stretch">
      <VStack gap={1} hAlign="start">
        <Text type="label" color="accent">Securitate</Text>
        <Heading level={1}>Autentificarea în doi pași</Heading>
        <Text color="secondary">
          Contul de operator cere un cod TOTP la fiecare autentificare. Codurile de recuperare sunt singura cale de
          intrare dacă pierzi telefonul.
        </Text>
      </VStack>

      <Banner
        status="success"
        title="2FA este activ"
        description="Parola singură nu mai deschide administrarea. Păstrează codurile de recuperare offline."
      />
      {notice && <Banner status="info" title={notice} />}
      {message && <Banner status="error" title={message} />}

      <Card padding={6}>
        <VStack gap={4} hAlign="stretch">
          <VStack gap={1} hAlign="start">
            <Heading level={2}>Generează coduri de recuperare noi</Heading>
            <Text color="secondary">
              Codurile vechi sunt invalidate imediat. Cele noi se afișează o singură dată.
            </Text>
          </VStack>
          <TextInput
            label="Parola contului"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
          />
          <Button
            label="Generează coduri noi"
            onClick={() => void generateCodes()}
            isLoading={busy === 'generate'}
          />
          {newCodes.length > 0 && (
            <VStack gap={2} hAlign="stretch">
              <Banner
                status="warning"
                title="Salvează-le acum"
                description="Nu le mai putem arăta din nou. Fiecare cod funcționează o singură dată."
              />
              <CodeBlock code={newCodes.join('\n')} title="Coduri de recuperare noi" language="plaintext" width="100%" />
            </VStack>
          )}
        </VStack>
      </Card>

      <Card padding={6}>
        <VStack gap={4} hAlign="stretch">
          <VStack gap={1} hAlign="start">
            <Heading level={2}>Dezactivează sau reînrolează</Heading>
            <Text color="secondary">
              Cerem parola și un cod curent. După dezactivare, administrarea rămâne închisă până la o nouă înrolare.
            </Text>
          </VStack>
          <TextInput
            label="Parola contului"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
          />
          <TextInput
            label="Cod curent din aplicație"
            value={code}
            onChange={setCode}
            inputMode="numeric"
            autoComplete="one-time-code"
          />
          <Button
            label="Dezactivează 2FA"
            variant="destructive"
            onClick={() => void disable()}
            isLoading={busy === 'disable'}
          />
        </VStack>
      </Card>
    </VStack>
  );
}
