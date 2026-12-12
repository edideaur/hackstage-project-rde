import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {List, ListItem} from '@astryxdesign/core/List';
import {Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {memberPaths} from '../navigation';
import {useMemberSession} from '../session';
import {MemberPage, SectionHeading} from '../ui';

type EarningRow = {society: string; song: string; amount: number; status?: string};

type UncountedGroup = {type: string; label: string; uploads: number; views: number};

type UncountedUpload = {
  uploadId: string;
  title: string;
  channel: string;
  views: number;
  group: string;
  url: string;
};

type UncountedViews = {
  asOf: string;
  fetchedAt: string;
  isrc: string;
  song: {isrc: string; title: string; artist: string; label: string};
  groups: UncountedGroup[];
  uploads: UncountedUpload[];
  totalViews: number;
  estimatedUncountedViews: number;
  source: 'cache' | 'youtube';
  illustrative: boolean;
};

type Earnings = {
  connected: boolean;
  isMock: boolean;
  degraded: boolean;
  stale: boolean;
  cached: boolean;
  needsReconnect: boolean;
  engineConfigured: boolean;
  source: 'engine' | 'cache' | 'mock' | 'none';
  asOf: string;
  currency: string;
  total: number;
  rows: EarningRow[];
  missingSocieties: string[];
  note: string;
  formulaUrl: string;
  uncounted?: UncountedViews | null;
};

function formatViews(value: number) {
  return new Intl.NumberFormat('ro-RO').format(value);
}

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat('ro-RO', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

function UploadRows({uploads, groupLabels}: {uploads: UncountedUpload[]; groupLabels: Map<string, string>}) {
  if (uploads.length === 0) {
    return <Text color="secondary">Nu apare niciun upload în această parte.</Text>;
  }
  return (
    <List hasDividers>
      {uploads.map(upload => (
        <ListItem
          key={upload.uploadId}
          label={<Text weight="medium">{upload.title}</Text>}
          description={<Text color="secondary">{upload.channel} · {groupLabels.get(upload.group) ?? 'Altă variantă'}</Text>}
          endContent={<Text weight="semibold" hasTabularNumbers>{formatViews(upload.views)}</Text>}
        />
      ))}
    </List>
  );
}

function UncountedSection({data}: {data: UncountedViews}) {
  const groups = data.groups.filter(group => group.uploads > 0);
  const groupLabels = new Map(data.groups.map(group => [group.type, group.label]));
  const officialUploads = data.uploads.filter(upload => upload.group === 'official');
  const copyUploads = data.uploads.filter(upload => upload.group !== 'official');
  const officialViews = data.groups
    .filter(group => group.type === 'official')
    .reduce((total, group) => total + group.views, 0);
  const copyViews = data.totalViews - officialViews;

  return (
    <VStack gap={4} width="100%">
      <SectionHeading
        title="Vizualizări necontorizate"
        description={`Upload-urile publice ale piesei ${data.song.title} (${data.song.artist}), separate între canalul oficial și copiile de verificat.`}
        action={
          <HStack gap={2} wrap="wrap">
            {data.illustrative && <Badge label="Ilustrativ" variant="warning" />}
            <Badge label={data.source === 'youtube' ? 'YouTube' : 'Cache local'} variant="neutral" />
          </HStack>
        }
      />

      <Grid width="100%" columns={3} gap={4}>
        <Card padding={5}>
          <VStack gap={1} hAlign="start">
            <Text type="label" color="secondary">Total vizualizări</Text>
            <Text size="lg" weight="semibold" hasTabularNumbers>{formatViews(data.totalViews)}</Text>
            <Text type="label" color="secondary">{data.uploads.length} upload-uri găsite</Text>
          </VStack>
        </Card>
        <Card padding={5}>
          <VStack gap={1} hAlign="start">
            <Text type="label" color="secondary">Necontorizate estimate</Text>
            <Text size="lg" weight="semibold" hasTabularNumbers>{formatViews(data.estimatedUncountedViews)}</Text>
            <Text type="label" color="secondary">pe copii și versiuni neoficiale</Text>
          </VStack>
        </Card>
        <Card padding={5}>
          <VStack gap={1} hAlign="start">
            <Text type="label" color="secondary">De verificat</Text>
            <Text size="lg" weight="semibold" hasTabularNumbers>{copyUploads.length}</Text>
            <Text type="label" color="secondary">upload-uri în afara canalului oficial</Text>
          </VStack>
        </Card>
      </Grid>

      <HStack gap={2} wrap="wrap">
        {groups.map(group => (
          <Badge
            key={group.type}
            label={`${group.label}: ${formatViews(group.views)}`}
            variant={group.type === 'official' ? 'success' : 'neutral'}
          />
        ))}
      </HStack>

      <VStack gap={2} width="100%">
        <HStack gap={2} wrap="wrap" vAlign="center">
          <Text weight="semibold">Oficial</Text>
          <Badge label={`${formatViews(officialViews)} vizualizări`} variant="success" />
        </HStack>
        <Text as="p" color="secondary">
          Upload-uri de pe canalul artistului sau al casei de discuri. Sunt partea care intră de obicei în raportare.
        </Text>
        <UploadRows uploads={officialUploads} groupLabels={groupLabels} />
      </VStack>

      <VStack gap={2} width="100%">
        <HStack gap={2} wrap="wrap" vAlign="center">
          <Text weight="semibold">Copii și versiuni de verificat</Text>
          <Badge label={`${formatViews(copyViews)} vizualizări`} variant="warning" />
        </HStack>
        <Text as="p" color="secondary">
          Reîncărcări, versiuni lyric, editări accelerate și alte variante care nu apar ca fiind oficiale.
        </Text>
        <UploadRows uploads={copyUploads} groupLabels={groupLabels} />
      </VStack>

      <Card padding={5} variant="muted">
        <VStack gap={2} hAlign="start">
          <Text type="label" color="accent">Cum citim cifrele</Text>
          <Text as="p">
            Estimarea pleacă de la upload-urile publice găsite, nu de la un raport al societății. Diferența dintre
            total și partea oficială arată cât ar putea lipsi din raportare, nu o sumă confirmată.
          </Text>
          <Text type="label" color="secondary">
            Actualizat la {formatDate(data.asOf)} · ISRC {data.isrc}
            {data.illustrative ? ' · date ilustrative pentru demo, fără raportare YouTube reală' : ''}.
          </Text>
        </VStack>
      </Card>
    </VStack>
  );
}

function connectionBanner(earnings: Earnings, onConnect: () => void, isBusy: boolean) {
  const withConnect = (title: string, status: 'warning' | 'info', note: string, label = 'Conectează motorul') => (
    <VStack gap={2} width="100%">
      <Banner status={status} title={title} description={note} />
      <HStack gap={2}>
        <Button label={label} size="sm" isLoading={isBusy} onClick={onConnect} />
      </HStack>
    </VStack>
  );

  if (earnings.needsReconnect) {
    return withConnect('Reconectează motorul de urmărire', 'warning', earnings.note, 'Reconectează');
  }
  if (earnings.degraded || earnings.stale) {
    return (
      <Banner
        status="warning"
        title={earnings.stale ? 'Ultima estimare salvată' : 'Date demonstrative temporare'}
        description={earnings.note}
      />
    );
  }
  if (earnings.isMock) {
    if (!earnings.connected) return withConnect('Date demonstrative', 'warning', earnings.note);
    return <Banner status="warning" title="Date demonstrative" description={earnings.note} />;
  }
  if (!earnings.connected) {
    return withConnect('Motorul de urmărire nu este conectat', 'info', earnings.note);
  }
  return (
    <Banner
      status="info"
      title="Conectat la motorul de urmărire"
      description={earnings.note}
    />
  );
}

export default function EarningsPage() {
  const {isSignedIn} = useMemberSession();
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);

  const load = async () => {
    const response = await fetch('/api/member-earnings', {credentials: 'same-origin', cache: 'no-store'});
    const data = await response.json();
    if (!response.ok) throw new Error(data.message ?? 'Estimarea nu a putut fi încărcată.');
    return data as Earnings;
  };

  useEffect(() => {
    let active = true;
    load()
      .then(data => {
        if (active) setEarnings(data);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Estimarea nu a putut fi încărcată.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isSignedIn]);

  const connect = async () => {
    setIsBusy(true);
    setError('');
    try {
      const response = await fetch('/api/engine/session', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Motorul nu a putut fi conectat.');
      setEarnings(await load());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Motorul nu a putut fi conectat.');
    } finally {
      setIsBusy(false);
    }
  };

  const disconnect = async () => {
    setIsBusy(true);
    setError('');
    try {
      const response = await fetch('/api/member/engine-link', {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Motorul nu a putut fi deconectat.');
      setEarnings(await load());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Motorul nu a putut fi deconectat.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <MemberPage
      eyebrow="Drepturi și plăți"
      title="Cât ai câștigat și nu ți s-a plătit încă."
      description="Estimările vin din motorul de urmărire și din rapoartele publice. Sunt un punct de plecare pentru discuția cu societatea, nu o sumă confirmată.">
      {!isSignedIn ? (
        <EmptyState
          headingLevel={2}
          icon="clock"
          title="Intră în cont ca să vezi estimarea"
          description="Estimarea este legată de membru și de piesele tale. Nu o afișăm public."
          actions={<Button label="Intră în cont" href={memberPaths.join} />}
        />
      ) : isLoading ? (
        <Text color="secondary" role="status">Se încarcă estimarea…</Text>
      ) : error ? (
        <Banner status="error" title={error} role="alert" />
      ) : earnings ? (
        <>
          {connectionBanner(earnings, connect, isBusy)}

          {earnings.missingSocieties.length > 0 && (
            <Banner
              status="warning"
              title="Date parțiale"
              description={`Motorul nu are încă date de la: ${earnings.missingSocieties.join(', ')}. Totalul poate fi mai mic decât suma reală.`}
            />
          )}

          <Grid columns={{minWidth: 140, max: 3, repeat: 'fit'}} gap={4} width="100%">
            <Card padding={4}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Total estimat</Text>
                <Text size="xl" weight="semibold" hasTabularNumbers>{formatMoney(earnings.total, earnings.currency)}</Text>
                <Text type="label" color="secondary">estimare, nu sumă confirmată</Text>
              </VStack>
            </Card>
            <Card padding={4}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Societăți</Text>
                <Text size="xl" weight="semibold" hasTabularNumbers>{new Set(earnings.rows.map(row => row.society)).size}</Text>
                <Text type="label" color="secondary">cu sume în lucru</Text>
              </VStack>
            </Card>
            <Card padding={4}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">Ultima actualizare</Text>
                <Text size="base" weight="semibold">{formatDate(earnings.asOf)}</Text>
                <HStack gap={2} wrap="wrap">
                  <Badge
                    label={earnings.isMock ? 'Demonstrativ' : earnings.stale ? 'Estimare salvată' : 'Motor conectat'}
                    variant={earnings.isMock || earnings.stale ? 'warning' : 'success'}
                  />
                  {earnings.cached && !earnings.stale && <Badge label="Din cache 60s" variant="neutral" />}
                </HStack>
              </VStack>
            </Card>
          </Grid>

          <VStack gap={3} width="100%">
            <SectionHeading
              title="Pe societate și piesă"
              description="Cifrele estimative sunt separate pe sursă, ca să vezi de unde vine diferența."
              action={
                <HStack gap={2} wrap="wrap">
                  <Button label="Vezi formula" variant="ghost" size="sm" href="#formula" />
                  {earnings.connected ? (
                    <Button label="Deconectează motorul" variant="secondary" size="sm" isLoading={isBusy} onClick={disconnect} />
                  ) : (
                    <Button label="Conectează motorul" size="sm" isLoading={isBusy} onClick={connect} />
                  )}
                </HStack>
              }
            />
            {!earnings.connected ? (
              <EmptyState
                headingLevel={2}
                icon="clock"
                title="Motorul nu este conectat"
                description="Conectează motorul de urmărire ca să cerem estimarea pentru piesele tale. Poți deconecta oricând."
                actions={<Button label="Conectează motorul" isLoading={isBusy} onClick={connect} />}
              />
            ) : earnings.rows.length > 0 ? (
              <List hasDividers>
                {earnings.rows.map(row => (
                  <ListItem
                    key={`${row.society}-${row.song}`}
                    label={<Text weight="medium">{row.song} · {row.society}</Text>}
                    description={<Text color="secondary">Estimat din utilizări raportate și monitorizate</Text>}
                    endContent={
                      <HStack gap={2} vAlign="center">
                        <Text weight="semibold">{formatMoney(row.amount, earnings.currency)}</Text>
                        <Badge label="Estimare" variant="neutral" />
                      </HStack>
                    }
                  />
                ))}
              </List>
            ) : (
              <EmptyState
                headingLevel={2}
                icon="clock"
                title="Nicio estimare de afișat încă"
                description="Motorul este conectat, dar catalogul pilot nu are încă sume pentru piesele tale. Revino după următoarea actualizare."
              />
            )}
          </VStack>

          {earnings.uncounted && <UncountedSection data={earnings.uncounted} />}

          <Card padding={6} variant="muted">
            <VStack gap={2} hAlign="start">
              <Text as="h2" id="formula" type="label" color="accent">Cum se calculează</Text>
              <Text as="p">
                Estimarea combină utilizările monitorizate cu datele raportate și aplică regulile de repartizare
                publicate de fiecare societate. Nu include sume neidentificate și nu garantează plata.
              </Text>
              <Text as="p" color="secondary">
                Formula completă și limitele ei sunt descrise în documentația motorului de urmărire. Suma afișată
                este o estimare, nu o sumă confirmată de societate.
              </Text>
              <HStack gap={2} wrap="wrap">
                <Link href={earnings.formulaUrl}>Vezi formula estimării</Link>
                <Link href={memberPaths.privacy}>Cum folosim datele</Link>
              </HStack>
              <Text type="label" color="secondary">
                Datele de câștig nu sunt copiate în baza de date Quorum; sunt cerute motorului și păstrate doar
                câteva secunde în memoria serverului.
              </Text>
            </VStack>
          </Card>
        </>
      ) : null}
    </MemberPage>
  );
}
