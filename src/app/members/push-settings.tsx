import {createISOTimeString} from '@astryxdesign/core';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Switch} from '@astryxdesign/core/Switch';
import {Text} from '@astryxdesign/core/Text';
import {TimeInput} from '@astryxdesign/core/TimeInput';
import {useCallback, useEffect, useState} from 'react';
import {membersPath} from '../quorum/navigation';
import {ApiError} from '../i18n/api-error';
import {useCopy} from '../i18n/provider';
import type {MessageKey} from '../i18n/messages/ro';
import {memberPaths} from './navigation';
import {
  currentSubscription,
  detectPushSupport,
  disablePush,
  enablePush,
  fetchPushConfig,
  saveSubscriptionOnServer,
  type PushConfig,
  type PushSupport,
} from './push-client';
import {useMemberSession} from './session';
import {MemberPage} from './ui';

type PushType = 'assembly_announced' | 'deadline_reminder' | 'summary_published' | 'proposal_milestone';

type Preferences = {
  types: Array<{type: PushType; enabled: boolean}>;
  quietHours: {enabled: boolean; start: string; end: string; timezone: string};
};

const typeKeys: Record<PushType, {label: MessageKey; description: MessageKey}> = {
  assembly_announced: {label: 'push.typeAssembly', description: 'push.typeAssemblyBody'},
  deadline_reminder: {label: 'push.typeDeadline', description: 'push.typeDeadlineBody'},
  summary_published: {label: 'push.typeSummary', description: 'push.typeSummaryBody'},
  proposal_milestone: {label: 'push.typeMilestone', description: 'push.typeMilestoneBody'},
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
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

export default function PushSettingsPage() {
  const copy = useCopy();
  const {isSignedIn, isLoading: isSessionLoading} = useMemberSession();
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [config, setConfig] = useState<PushConfig | null>(null);
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [quiet, setQuiet] = useState<Preferences['quietHours'] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Bucharest';

  const load = useCallback(async () => {
    const detected = detectPushSupport();
    setSupport(detected);
    const pushConfig = await fetchPushConfig().catch(() => ({enabled: false, publicKey: null}));
    setConfig(pushConfig);
    if (detected.state !== 'ready' || !pushConfig.enabled) return;
    setPermission(Notification.permission);
    if (!isSignedIn) return;
    const loaded = await api<Preferences>('/api/member/push/preferences');
    setPreferences(loaded);
    setQuiet(loaded.quietHours);
    if (Notification.permission === 'granted') {
      const subscription = await currentSubscription().catch(() => null);
      setIsSubscribed(subscription !== null);
      // Re-register so the server row (and its last-seen time) always matches this browser.
      if (subscription) await saveSubscriptionOnServer(subscription).catch(() => {});
    }
  }, [isSignedIn]);

  useEffect(() => {
    if (isSessionLoading) return;
    void load().catch(() => setError(copy.t('push.loadError')));
  }, [copy, isSessionLoading, load]);

  async function turnOn() {
    if (!config?.publicKey) return;
    setError('');
    setNotice('');
    setIsBusy(true);
    try {
      // Permission is requested here, on the click, and nowhere else.
      const result = await enablePush(config.publicKey);
      setPermission(Notification.permission);
      if (result === 'enabled') {
        setIsSubscribed(true);
        setNotice(copy.t('push.enabledNotice'));
      } else if (result === 'dismissed') {
        setNotice(copy.t('push.dismissedNotice'));
      }
    } catch (cause) {
      setError(copy.errorText(cause));
    } finally {
      setIsBusy(false);
    }
  }

  async function turnOff() {
    setError('');
    setNotice('');
    setIsBusy(true);
    try {
      await disablePush();
      setIsSubscribed(false);
      setNotice(copy.t('push.disabledNotice'));
    } catch {
      setError(copy.t('push.disableError'));
    } finally {
      setIsBusy(false);
    }
  }

  async function savePreferences(body: unknown) {
    setError('');
    try {
      const saved = await api<Preferences>('/api/member/push/preferences', {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      setPreferences(saved);
      setQuiet(saved.quietHours);
      return true;
    } catch (cause) {
      setError(copy.errorText(cause));
      return false;
    }
  }

  async function saveQuiet(next: Preferences['quietHours']) {
    setQuiet(next);
    if (await savePreferences({quietHours: {...next, timezone}})) setNotice(copy.t('push.quietSaved'));
  }

  let status;
  if (isSessionLoading || support === null || config === null) {
    status = <Text color="secondary">{copy.t('push.loading')}</Text>;
  } else if (!isSignedIn) {
    status = (
      <Banner
        status="info"
        title={copy.t('push.signInTitle')}
        description={copy.t('push.signInBody')}
        endContent={<Button label={copy.t('common.signIn')} href={memberPaths.join} />}
      />
    );
  } else if (support.state === 'ios-needs-install') {
    status = <Banner status="info" title={copy.t('push.iosTitle')} description={copy.t('push.iosBody')} />;
  } else if (support.state === 'unsupported') {
    status = <Banner status="warning" title={copy.t('push.unsupportedTitle')} description={copy.t('push.unsupportedBody')} />;
  } else if (!config.enabled) {
    status = <Banner status="warning" title={copy.t('push.unavailableTitle')} description={copy.t('push.unavailableBody')} />;
  } else if (permission === 'denied') {
    status = <Banner status="warning" title={copy.t('push.deniedTitle')} description={copy.t('push.deniedBody')} />;
  } else if (isSubscribed) {
    status = (
      <Banner
        status="success"
        title={copy.t('push.activeTitle')}
        endContent={<Button label={copy.t('push.stop')} isDisabled={isBusy} onClick={() => void turnOff()} />}
      />
    );
  } else {
    status = (
      <VStack gap={3} hAlign="start">
        <Text as="p" color="secondary">{copy.t('push.permissionBody')}</Text>
        <Button
          label={copy.t(isBusy ? 'push.enabling' : 'push.enable')}
          variant="primary"
          isDisabled={isBusy}
          onClick={() => void turnOn()}
        />
      </VStack>
    );
  }

  const canConfigure = isSignedIn && preferences !== null && quiet !== null;
  const start = createISOTimeString(quiet?.start ?? '22:00') ?? undefined;
  const end = createISOTimeString(quiet?.end ?? '08:00') ?? undefined;

  return (
    <MemberPage
      eyebrow={copy.t('push.eyebrow')}
      title={copy.t('push.title')}
      description={copy.t('push.description')}
      backHref={membersPath}
      backLabel={copy.t('privacy.backHome')}>
      {error && <Banner status="error" title={error} />}
      {notice && <Banner status="success" title={notice} isDismissable onDismiss={() => setNotice('')} />}

      <Card padding={6}>
        <VStack gap={4} hAlign="start" width="100%" maxWidth={620}>
          <Text size="lg" weight="semibold">{copy.t('push.deviceTitle')}</Text>
          {status}
          <Text type="label" color="secondary">{copy.t('push.deviceNote')}</Text>
          <Button label={copy.t('push.privacyLink')} size="sm" href={memberPaths.privacy} />
        </VStack>
      </Card>

      {canConfigure && (
        <>
          <Card padding={6}>
            <VStack gap={4} hAlign="start" width="100%" maxWidth={620}>
              <Text size="lg" weight="semibold">{copy.t('push.whatTitle')}</Text>
              {preferences.types.map(item => (
                <Switch
                  key={item.type}
                  label={copy.t(typeKeys[item.type].label)}
                  description={copy.t(typeKeys[item.type].description)}
                  value={item.enabled}
                  onChange={enabled => void savePreferences({types: {[item.type]: enabled}})}
                />
              ))}
            </VStack>
          </Card>

          <Card padding={6}>
            <VStack gap={4} hAlign="start" width="100%" maxWidth={620}>
              <Text size="lg" weight="semibold">{copy.t('push.quietTitle')}</Text>
              <Switch
                label={copy.t('push.quietLabel')}
                description={copy.t('push.quietDescription', {timezone})}
                value={quiet.enabled}
                onChange={enabled => void saveQuiet({...quiet, enabled, timezone})}
              />
              {quiet.enabled && (
                <HStack gap={4} wrap="wrap">
                  <TimeInput
                    label={copy.t('push.from')}
                    hourFormat="24h"
                    value={start}
                    onChange={value => value && void saveQuiet({...quiet, start: value.slice(0, 5), timezone})}
                  />
                  <TimeInput
                    label={copy.t('push.until')}
                    hourFormat="24h"
                    value={end}
                    onChange={value => value && void saveQuiet({...quiet, end: value.slice(0, 5), timezone})}
                  />
                </HStack>
              )}
            </VStack>
          </Card>
        </>
      )}
    </MemberPage>
  );
}
