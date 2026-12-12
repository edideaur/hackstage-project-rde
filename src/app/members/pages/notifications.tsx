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
import {useCopy} from '../../i18n/provider';
import type {MessageKey} from '../../i18n/messages/ro';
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

const categoryKeys: Record<Category, {label: MessageKey; description: MessageKey}> = {
  assembly_announced: {label: 'notifications.catAssembly', description: 'notifications.catAssemblyBody'},
  proxy_deadline: {label: 'notifications.catProxy', description: 'notifications.catProxyBody'},
  proposal_deadline: {label: 'notifications.catProposal', description: 'notifications.catProposalBody'},
  summary_published: {label: 'notifications.catSummary', description: 'notifications.catSummaryBody'},
};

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
  const data = await response.json().catch(() => null) as (T & {message?: string; code?: string}) | null;
  if (!response.ok) {
    throw new ApiError(data?.message ?? 'Something went wrong. Try again.', response.status, data?.code);
  }
  return data as T;
}

export default function NotificationsPage() {
  const copy = useCopy();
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
        if (active) setError(copy.errorText(cause));
      });
    return () => {
      active = false;
    };
  }, [copy, isSignedIn]);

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
      setError(copy.errorText(cause));
    } finally {
      setIsBusy(false);
    }
  }

  const hasEmail = email.trim().length > 0;

  return (
    <MemberPage
      eyebrow={copy.t('notifications.eyebrow')}
      title={copy.t('notifications.title')}
      description={copy.t('notifications.description')}
      backHref={memberPaths.home}
      backLabel={copy.t('privacy.backHome')}>
      {!isLoading && !isSignedIn && (
        <Banner
          status="info"
          title={copy.t('notifications.signInTitle')}
          description={copy.t('notifications.signInBody')}
          endContent={<Button label={copy.t('common.signIn')} href={memberPaths.join} />}
        />
      )}

      {error && <Banner status="error" title={error} />}
      {saved && <Banner status="success" title={copy.t('notifications.saved')} />}
      {prefs?.suppressed && (
        <Banner
          status="warning"
          title={copy.t('notifications.suppressedTitle')}
          description={copy.t('notifications.suppressedBody')}
        />
      )}

      {isSignedIn && (
        <Card padding={6}>
          <VStack gap={5} hAlign="start" width="100%" maxWidth={620}>
            <TextInput
              label={copy.t('notifications.emailLabel')}
              description={copy.t('notifications.emailDescription')}
              value={email}
              onChange={setEmail}
              placeholder={copy.t('notifications.emailPlaceholder')}
              autoComplete="email"
              isOptional
            />

            <VStack gap={3} hAlign="start" width="100%">
              {(Object.keys(categoryKeys) as Category[]).map(category => (
                <Switch
                  key={category}
                  label={copy.t(categoryKeys[category].label)}
                  description={copy.t(categoryKeys[category].description)}
                  value={enabled[category]}
                  isDisabled={isBusy}
                  onChange={value => setEnabled({...enabled, [category]: value})}
                />
              ))}
            </VStack>

            <CheckboxInput
              label={copy.t('notifications.consentFull')}
              value={consent}
              onChange={setConsent}
            />

            <HStack gap={2} wrap="wrap">
              <Button
                label={copy.t(isBusy ? 'notifications.saving' : 'notifications.save')}
                variant="primary"
                isDisabled={isBusy || (hasEmail && !consent)}
                onClick={() => void save()}
              />
              <Button label={copy.t('common.privacyNotice')} href={privacyPath} />
            </HStack>
          </VStack>
        </Card>
      )}

      <Text color="secondary" type="label">{copy.t('notifications.footer')}</Text>
    </MemberPage>
  );
}
