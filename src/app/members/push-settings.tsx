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

const typeCopy: Record<PushType, {label: string; description: string}> = {
  assembly_announced: {
    label: 'Adunare anunțată',
    description: 'Când o societate din care faci parte convoacă o adunare generală.',
  },
  deadline_reminder: {
    label: 'Termene care se apropie',
    description: 'Un memento înainte de termenul pentru procură sau pentru intenția de vot.',
  },
  summary_published: {
    label: 'Rezumat publicat',
    description: 'Când agenda unei adunări are rezumatele pe înțelesul tău, gata de citit.',
  },
  proposal_milestone: {
    label: 'Pași importanți la propuneri',
    description: 'Când o propunere ajunge la pragul de susținere sau este depusă.',
  },
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    headers: init?.body ? {'Content-Type': 'application/json'} : undefined,
  });
  const data = await response.json().catch(() => null) as (T & {message?: string}) | null;
  if (!response.ok) throw new Error(data?.message ?? 'Ceva nu a funcționat. Încearcă din nou.');
  return data as T;
}

export default function PushSettingsPage() {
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
    void load().catch(() => setError('Nu am putut încărca setările de notificări.'));
  }, [isSessionLoading, load]);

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
        setNotice('Gata, vei primi notificări pe acest dispozitiv.');
      } else if (result === 'dismissed') {
        setNotice('Nu ai ales nimic. Poți încerca din nou oricând.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nu am putut activa notificările.');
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
      setNotice('Notificările sunt oprite pe acest dispozitiv.');
    } catch {
      setError('Nu am putut opri notificările. Încearcă din nou.');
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
      setError(cause instanceof Error ? cause.message : 'Nu am putut salva preferințele.');
      return false;
    }
  }

  async function saveQuiet(next: Preferences['quietHours']) {
    setQuiet(next);
    if (await savePreferences({quietHours: {...next, timezone}})) setNotice('Orele liniștite au fost salvate.');
  }

  let status;
  if (isSessionLoading || support === null || config === null) {
    status = <Text color="secondary">Se încarcă…</Text>;
  } else if (!isSignedIn) {
    status = (
      <Banner
        status="info"
        title="Intră în cont ca să primești notificări"
        description="Notificările sunt legate de contul tău, ca să știm ce societăți și adunări te privesc."
        endContent={<Button label="Intră în cont" href={memberPaths.join} />}
      />
    );
  } else if (support.state === 'ios-needs-install') {
    status = (
      <Banner
        status="info"
        title="Adaugă Quorum pe ecranul principal"
        description="Pe iPhone și iPad, notificările funcționează doar după ce adaugi aplicația pe ecranul principal: în Safari apasă Partajare, apoi „Adaugă pe ecranul principal”, deschide Quorum de acolo și revino la această pagină."
      />
    );
  } else if (support.state === 'unsupported') {
    status = (
      <Banner
        status="warning"
        title="Browserul tău nu poate primi notificări"
        description="Încearcă Chrome pe Android, sau o versiune recentă de Safari, Firefox sau Edge. Poți folosi Quorum și fără notificări."
      />
    );
  } else if (!config.enabled) {
    status = (
      <Banner
        status="warning"
        title="Notificările nu sunt încă disponibile"
        description="Serverul nu are notificările push configurate. Revino mai târziu."
      />
    );
  } else if (permission === 'denied') {
    status = (
      <Banner
        status="warning"
        title="Notificările sunt blocate în browser"
        description="Ai refuzat permisiunea. Ca s-o schimbi, deschide setările site-ului din browser (iconița de lângă adresă) sau setările aplicației din telefon, permite notificările, apoi reîncarcă pagina."
      />
    );
  } else if (isSubscribed) {
    status = (
      <Banner
        status="success"
        title="Notificările sunt active pe acest dispozitiv"
        endContent={<Button label="Oprește" isDisabled={isBusy} onClick={() => void turnOff()} />}
      />
    );
  } else {
    status = (
      <VStack gap={3} hAlign="start">
        <Text as="p" color="secondary">
          Browserul îți va cere acum permisiunea. Poți refuza și continua să folosești Quorum normal.
        </Text>
        <Button
          label={isBusy ? 'Se activează…' : 'Activează notificările'}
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
      eyebrow="Notificări pe telefon"
      title="Află la timp, fără să cauți."
      description="Îți trimitem o notificare scurtă doar când se schimbă ceva care te privește: o adunare nouă, un termen aproape, un rezumat gata sau un pas la o propunere."
      backHref={membersPath}
      backLabel="Înapoi acasă">
      {error && <Banner status="error" title={error} />}
      {notice && <Banner status="success" title={notice} isDismissable onDismiss={() => setNotice('')} />}

      <Card padding={6}>
        <VStack gap={4} hAlign="start" width="100%" maxWidth={620}>
          <Text size="lg" weight="semibold">Pe acest dispozitiv</Text>
          {status}
          <Text type="label" color="secondary">
            Nu trimitem reclame și nu includem intențiile tale de vot în notificări. Oprești oricând de aici,
            iar la deconectare ștergem automat abonarea de pe acest dispozitiv.
          </Text>
          <Button label="Cum folosim datele pentru notificări" size="sm" href={memberPaths.privacy} />
        </VStack>
      </Card>

      {canConfigure && (
        <>
          <Card padding={6}>
            <VStack gap={4} hAlign="start" width="100%" maxWidth={620}>
              <Text size="lg" weight="semibold">Ce vrei să primești</Text>
              {preferences.types.map(item => (
                <Switch
                  key={item.type}
                  label={typeCopy[item.type].label}
                  description={typeCopy[item.type].description}
                  value={item.enabled}
                  onChange={enabled => void savePreferences({types: {[item.type]: enabled}})}
                />
              ))}
            </VStack>
          </Card>

          <Card padding={6}>
            <VStack gap={4} hAlign="start" width="100%" maxWidth={620}>
              <Text size="lg" weight="semibold">Ore liniștite</Text>
              <Switch
                label="Nu mă deranja în anumite ore"
                description={`În acest interval nu trimitem notificări. Fusul orar: ${timezone}.`}
                value={quiet.enabled}
                onChange={enabled => void saveQuiet({...quiet, enabled, timezone})}
              />
              {quiet.enabled && (
                <HStack gap={4} wrap="wrap">
                  <TimeInput
                    label="De la"
                    hourFormat="24h"
                    value={start}
                    onChange={value => value && void saveQuiet({...quiet, start: value.slice(0, 5), timezone})}
                  />
                  <TimeInput
                    label="Până la"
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
