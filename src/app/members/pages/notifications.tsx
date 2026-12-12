import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Switch} from '@astryxdesign/core/Switch';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useEffect, useState} from 'react';
import {privacyPath} from '../../quorum/navigation';
import {memberPaths} from '../navigation';
import {ApiError, useMemberSession} from '../session';
import {MemberPage} from '../ui';

type Category = 'assembly_announced' | 'proxy_deadline' | 'proposal_deadline' | 'summary_published';

type Preferences = {
  email: string | null;
  consent: boolean;
  suppressed: boolean;
  consentText: string;
  categories: Record<Category, boolean>;
};

const categories: Array<{id: Category; label: string; description: string}> = [
  {
    id: 'assembly_announced',
    label: 'Adunare generală anunțată',
    description: 'Un mesaj când societatea ta anunță o adunare nouă.',
  },
  {
    id: 'proxy_deadline',
    label: 'Termenul pentru procură',
    description: 'Memento cu 7, 3 și 1 zi înainte de termen, dacă nu ai pregătit deja o procură.',
  },
  {
    id: 'proposal_deadline',
    label: 'Termenul pentru propuneri',
    description: 'Un memento când se apropie termenul de depunere a propunerilor.',
  },
  {
    id: 'summary_published',
    label: 'Rezumate noi publicate',
    description: 'Un mesaj când sunt publicate rezumatele verificate ale agendei.',
  },
];

const emptyCategories: Record<Category, boolean> = {
  assembly_announced: false,
  proxy_deadline: false,
  proposal_deadline: false,
  summary_published: false,
};

async function request<T>(init?: RequestInit): Promise<T> {
  const response = await fetch('/api/member/email-preferences', {
    ...init,
    credentials: 'same-origin',
    headers: init?.body ? {'Content-Type': 'application/json'} : undefined,
  });
  const data = await response.json().catch(() => null) as (T & {message?: string}) | null;
  if (!response.ok) {
    throw new ApiError(data?.message ?? 'Ceva nu a funcționat. Încearcă din nou.', response.status);
  }
  return data as T;
}

export default function NotificationsPage() {
  const {isSignedIn, isLoading} = useMemberSession();
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [enabled, setEnabled] = useState<Record<Category, boolean>>(emptyCategories);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  function apply(next: Preferences) {
    setPrefs(next);
    setEmail(next.email ?? '');
    setConsent(next.consent);
    setEnabled(next.categories);
  }

  useEffect(() => {
    if (!isSignedIn) return;
    let active = true;
    request<Preferences>()
      .then(next => {
        if (active) apply(next);
      })
      .catch(cause => {
        if (active) setError(cause instanceof Error ? cause.message : 'Nu am putut încărca preferințele.');
      });
    return () => {
      active = false;
    };
  }, [isSignedIn]);

  async function save() {
    setError('');
    setSaved(false);
    setIsBusy(true);
    try {
      apply(await request<Preferences>({
        method: 'PUT',
        body: JSON.stringify({email, consent, categories: enabled}),
      }));
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nu am putut salva preferințele.');
    } finally {
      setIsBusy(false);
    }
  }

  const hasEmail = email.trim().length > 0;

  return (
    <MemberPage
      eyebrow="Notificări"
      title="Primești un email doar când contează."
      description="Alegi ce categorii vrei să primești. Fără adresă de email nu trimitem nimic, iar orice mesaj are un link de dezabonare dintr-un click."
      backHref={memberPaths.home}
      backLabel="Înapoi acasă">
      {!isLoading && !isSignedIn && (
        <Banner
          status="info"
          title="Intră în cont ca să alegi notificările"
          description="Preferințele sunt legate de contul tău."
          endContent={<Button label="Intră în cont" href={memberPaths.join} />}
        />
      )}

      {error && <Banner status="error" title={error} />}
      {saved && <Banner status="success" title="Preferințele au fost salvate." />}
      {prefs?.suppressed && (
        <Banner
          status="warning"
          title="Nu mai trimitem la această adresă"
          description="Adresa a fost respinsă sau marcată drept nedorită de furnizorul de email. Introdu o adresă nouă ca să reactivezi notificările."
        />
      )}

      {isSignedIn && (
        <Card padding={6}>
          <VStack gap={5} hAlign="start" width="100%" maxWidth={620}>
            <TextInput
              label="Adresa de email"
              description="O folosim doar pentru categoriile bifate mai jos."
              value={email}
              onChange={setEmail}
              placeholder="nume@exemplu.ro"
              autoComplete="email"
              isOptional
            />

            <VStack gap={3} hAlign="start" width="100%">
              {categories.map(category => (
                <Switch
                  key={category.id}
                  label={category.label}
                  description={category.description}
                  value={enabled[category.id]}
                  isDisabled={isBusy}
                  onChange={value => setEnabled({...enabled, [category.id]: value})}
                />
              ))}
            </VStack>

            <CheckboxInput
              label={prefs?.consentText ?? 'Sunt de acord să primesc emailuri despre categoriile bifate.'}
              value={consent}
              onChange={setConsent}
            />

            <HStack gap={2} wrap="wrap">
              <Button
                label={isBusy ? 'Se salvează…' : 'Salvează preferințele'}
                variant="primary"
                isDisabled={isBusy || (hasEmail && !consent)}
                onClick={() => void save()}
              />
              <Button label="Nota de confidențialitate" href={privacyPath} />
            </HStack>
          </VStack>
        </Card>
      )}

      <Text color="secondary" type="label">
        Eventualele mesaje esențiale despre securitatea contului sunt separate și nu depind de aceste alegeri.
        Lăsând adresa goală și salvând, ștergem adresa și oprim toate notificările.
      </Text>
    </MemberPage>
  );
}
