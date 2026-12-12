import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {ApiError} from '../../i18n/api-error';
import {useCopy} from '../../i18n/provider';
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
  isMock: boolean;
  connected: boolean;
  asOf: string;
  currency: string;
  total: number;
  rows: EarningRow[];
  uncounted?: UncountedViews | null;
  note: string;
};

function UploadRows({uploads, groupLabels}: {uploads: UncountedUpload[]; groupLabels: Map<string, string>}) {
  const copy = useCopy();
  if (uploads.length === 0) {
    return <Text color="secondary">{copy.t('earnings.noUploads')}</Text>;
  }
  return (
    <List hasDividers>
      {uploads.map(upload => (
        <ListItem
          key={upload.uploadId}
          label={<Text weight="medium">{upload.title}</Text>}
          description={
            <Text color="secondary">
              {upload.channel} · {groupLabels.get(upload.group) ?? copy.t('earnings.otherVariant')}
            </Text>
          }
          endContent={<Text weight="semibold" hasTabularNumbers>{copy.number(upload.views)}</Text>}
        />
      ))}
    </List>
  );
}

function UncountedSection({data}: {data: UncountedViews}) {
  const copy = useCopy();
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
        title={copy.t('earnings.uncountedTitle')}
        description={copy.t('earnings.uncountedDescription', {
          title: data.song.title,
          artist: data.song.artist,
        })}
        action={
          <HStack gap={2} wrap="wrap">
            {data.illustrative && <Badge label={copy.t('earnings.illustrative')} variant="warning" />}
            <Badge
              label={copy.t(data.source === 'youtube' ? 'earnings.sourceYoutube' : 'earnings.sourceCache')}
              variant="neutral"
            />
          </HStack>
        }
      />

      <Grid width="100%" columns={3} gap={4}>
        <Card padding={5}>
          <VStack gap={1} hAlign="start">
            <Text type="label" color="secondary">{copy.t('earnings.totalViews')}</Text>
            <Text size="lg" weight="semibold" hasTabularNumbers>{copy.number(data.totalViews)}</Text>
            <Text type="label" color="secondary">{copy.t('earnings.uploadsFound', {count: data.uploads.length})}</Text>
          </VStack>
        </Card>
        <Card padding={5}>
          <VStack gap={1} hAlign="start">
            <Text type="label" color="secondary">{copy.t('earnings.estimatedUncounted')}</Text>
            <Text size="lg" weight="semibold" hasTabularNumbers>{copy.number(data.estimatedUncountedViews)}</Text>
            <Text type="label" color="secondary">{copy.t('earnings.onCopies')}</Text>
          </VStack>
        </Card>
        <Card padding={5}>
          <VStack gap={1} hAlign="start">
            <Text type="label" color="secondary">{copy.t('earnings.toReview')}</Text>
            <Text size="lg" weight="semibold" hasTabularNumbers>{copyUploads.length}</Text>
            <Text type="label" color="secondary">{copy.t('earnings.outsideOfficial')}</Text>
          </VStack>
        </Card>
      </Grid>

      <HStack gap={2} wrap="wrap">
        {groups.map(group => (
          <Badge
            key={group.type}
            label={`${group.label}: ${copy.number(group.views)}`}
            variant={group.type === 'official' ? 'success' : 'neutral'}
          />
        ))}
      </HStack>

      <VStack gap={2} width="100%">
        <HStack gap={2} wrap="wrap" vAlign="center">
          <Text weight="semibold">{copy.t('earnings.official')}</Text>
          <Badge label={copy.t('earnings.views', {count: copy.number(officialViews)})} variant="success" />
        </HStack>
        <Text as="p" color="secondary">{copy.t('earnings.officialDescription')}</Text>
        <UploadRows uploads={officialUploads} groupLabels={groupLabels} />
      </VStack>

      <VStack gap={2} width="100%">
        <HStack gap={2} wrap="wrap" vAlign="center">
          <Text weight="semibold">{copy.t('earnings.copiesTitle')}</Text>
          <Badge label={copy.t('earnings.views', {count: copy.number(copyViews)})} variant="warning" />
        </HStack>
        <Text as="p" color="secondary">{copy.t('earnings.copiesDescription')}</Text>
        <UploadRows uploads={copyUploads} groupLabels={groupLabels} />
      </VStack>

      <Card padding={5} variant="muted">
        <VStack gap={2} hAlign="start">
          <Text type="label" color="accent">{copy.t('earnings.howToRead')}</Text>
          <Text as="p">{copy.t('earnings.howToReadBody')}</Text>
          <Text type="label" color="secondary">
            {copy.t('earnings.updatedAt', {
              date: copy.date(data.asOf),
              isrc: data.isrc,
              illustrative: data.illustrative ? copy.t('earnings.illustrativeSuffix') : '',
            })}
          </Text>
        </VStack>
      </Card>
    </VStack>
  );
}

export default function EarningsPage() {
  const copy = useCopy();
  const {isSignedIn} = useMemberSession();
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/earnings', {credentials: 'same-origin', cache: 'no-store'})
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new ApiError(data.message, response.status, data.code);
        return data as Earnings;
      })
      .then(data => {
        if (active) setEarnings(data);
      })
      .catch((cause: unknown) => {
        if (active) setError(copy.errorText(cause));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [copy, isSignedIn]);

  return (
    <MemberPage
      eyebrow={copy.t('earnings.eyebrow')}
      title={copy.t('earnings.title')}
      description={copy.t('earnings.description')}>
      {!isSignedIn ? (
        <EmptyState
          headingLevel={2}
          icon="clock"
          title={copy.t('earnings.signInTitle')}
          description={copy.t('earnings.signInBody')}
          actions={<Button label={copy.t('common.signIn')} href={memberPaths.join} />}
        />
      ) : isLoading ? (
        <Text color="secondary" role="status">{copy.t('earnings.loading')}</Text>
      ) : error ? (
        <Banner status="error" title={error} role="alert" />
      ) : earnings ? (
        <>
          <Banner
            status={earnings.isMock ? 'warning' : 'info'}
            title={copy.t(earnings.isMock ? 'earnings.mockTitle' : 'earnings.liveTitle')}
            description={copy.t(earnings.isMock ? 'earnings.mockNote' : 'earnings.liveNote')}
          />

          <Grid columns={{minWidth: 140, max: 3, repeat: 'fit'}} gap={4} width="100%">
            <Card padding={4}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">{copy.t('earnings.total')}</Text>
                <Text size="xl" weight="semibold" hasTabularNumbers>{copy.money(earnings.total, earnings.currency)}</Text>
                <Text type="label" color="secondary">{copy.t('earnings.beforeRegularization')}</Text>
              </VStack>
            </Card>
            <Card padding={4}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">{copy.t('earnings.societies')}</Text>
                <Text size="xl" weight="semibold" hasTabularNumbers>{new Set(earnings.rows.map(row => row.society)).size}</Text>
                <Text type="label" color="secondary">{copy.t('earnings.withAmounts')}</Text>
              </VStack>
            </Card>
            <Card padding={4}>
              <VStack gap={1} hAlign="start">
                <Text type="label" color="secondary">{copy.t('earnings.lastUpdate')}</Text>
                <Text size="base" weight="semibold">{copy.date(earnings.asOf)}</Text>
                <Badge
                  label={copy.t(earnings.isMock ? 'common.sample' : 'earnings.connected')}
                  variant={earnings.isMock ? 'warning' : 'success'}
                />
              </VStack>
            </Card>
          </Grid>

          <VStack gap={3} width="100%">
            <SectionHeading
              title={copy.t('earnings.perSociety')}
              description={copy.t('earnings.perSocietyDescription')}
            />
            {earnings.rows.length > 0 ? (
              <List hasDividers>
                {earnings.rows.map(row => (
                  <ListItem
                    key={`${row.society}-${row.song}`}
                    label={<Text weight="medium">{row.song} · {row.society}</Text>}
                    description={<Text color="secondary">{copy.t('earnings.rowDescription')}</Text>}
                    endContent={
                      <HStack gap={2} vAlign="center">
                        <Text weight="semibold">{copy.money(row.amount, earnings.currency)}</Text>
                        <Badge label={copy.t('earnings.estimate')} variant="neutral" />
                      </HStack>
                    }
                  />
                ))}
              </List>
            ) : (
              <Text color="secondary">{copy.t('earnings.noRows')}</Text>
            )}
          </VStack>

          {earnings.uncounted && <UncountedSection data={earnings.uncounted} />}

          <Card padding={6} variant="muted">
            <VStack gap={2} hAlign="start">
              <Text type="label" color="accent">{copy.t('earnings.howCalculated')}</Text>
              <Text as="p">{copy.t('earnings.howCalculatedBody')}</Text>
              <Text type="label" color="secondary">{copy.t('earnings.notCopied')}</Text>
            </VStack>
          </Card>
        </>
      ) : null}
    </MemberPage>
  );
}
