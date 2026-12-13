import {Card} from '@astryxdesign/core/Card';
import {Divider} from '@astryxdesign/core/Divider';
import {HStack, Layout, LayoutContent, LayoutHeader, VStack} from '@astryxdesign/core/Layout';
import {StatusDot} from '@astryxdesign/core/StatusDot';
import {Heading, Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {useRouteViewport} from '../../../gallery-route-viewport';
import {radioApiPath, radioCheckIntervalMs, type RadioSnapshot} from '../../shared/radio';
import RadioPlayer from './player';

const readEveryMs = 2_500;
const statuses = {
  waiting: {title: 'Listening for a song…', dot: 'accent'},
  matched: {title: 'Song identified', dot: 'success'},
  no_match: {title: 'No song identified', dot: 'neutral'},
  rate_limited: {title: 'Shazam rate limit reached', dot: 'warning'},
  proxy_unconfigured: {title: 'Recognition proxy is not configured', dot: 'warning'},
  unavailable: {title: 'Song recognition unavailable', dot: 'warning'},
} as const;
const timeFormat = new Intl.DateTimeFormat('en-GB', {timeStyle: 'medium', timeZone: 'Europe/London'});

export default function RadioPage() {
  const [snapshot, setSnapshot] = useState<RadioSnapshot>({status: 'waiting', checkedAt: null, track: null});
  useRouteViewport('BBC Radio 2 · Now playing');

  useEffect(() => {
    const request = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const response = await fetch(radioApiPath, {
          credentials: 'omit',
          cache: 'no-store',
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(8_000)]),
        });
        if (!response.ok) throw new Error('Radio status unavailable');
        const status = await response.json() as RadioSnapshot;
        if (!request.signal.aborted) setSnapshot(status);
      } catch {
        if (!request.signal.aborted) setSnapshot(previous => ({status: 'unavailable', checkedAt: previous.checkedAt, track: null}));
      }
      if (!request.signal.aborted) timer = setTimeout(() => void refresh(), readEveryMs);
    }
    void refresh();
    return () => {
      request.abort();
      clearTimeout(timer);
    };
  }, []);

  const track = snapshot.track;
  const status = statuses[snapshot.status];
  return (
    <Layout height="auto" contentWidth={640}
      header={<LayoutHeader padding={6} hasDivider>
        <HStack gap={3} hAlign="between" vAlign="center" wrap="wrap">
          <Text weight="bold">BBC Radio 2</Text>
          <Text type="label" color="secondary">LIVE SONG DETECTION</Text>
        </HStack>
      </LayoutHeader>}
      content={<LayoutContent role="main" padding={6} isScrollable={false}>
        <VStack gap={10}>
          <VStack gap={6}>
            <Heading level={1} type="display-2">Now playing</Heading>
            <Card padding={6} width="100%">
              <VStack gap={4}>
                <VStack gap={3} role="status" aria-atomic="true">
                  <HStack gap={2} vAlign="center">
                    <StatusDot variant={status.dot} label={status.title} isPulsing={snapshot.status === 'waiting'} />
                    <Text type="label" color="secondary">{status.title}</Text>
                  </HStack>
                  {track && <VStack gap={1}>
                    <Heading level={2} type="display-3" wordBreak="break-word">{track.title}</Heading>
                    {track.artist && <Text as="p" type="large">{track.artist}</Text>}
                  </VStack>}
                </VStack>
                <Divider />
                <RadioPlayer />
                <Divider />
                <HStack gap={2} hAlign="between" vAlign="center" wrap="wrap">
                  <Text color="secondary">Shazam checks every {radioCheckIntervalMs / 1000} seconds.</Text>
                  {snapshot.checkedAt && <Text as="p" type="label" hasTabularNumbers>
                    Last check · {timeFormat.format(new Date(snapshot.checkedAt))} UK time
                  </Text>}
                </HStack>
              </VStack>
            </Card>
          </VStack>
        </VStack>
      </LayoutContent>}
    />
  );
}
