import {Button} from '@astryxdesign/core/Button';
import {VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {useEffect, useState} from 'react';
import {signInPath} from '../../../gallery-navigation';
import type {MoneyData} from '../../shared/royalty';
import {useCopy} from '../i18n/provider';
import {memberPaths} from '../members/navigation';
import {MemberPage} from '../members/ui';
import {SongDetail, Songs, Sources} from './catalogue';
import {MoneyOverview} from './overview';

export default function GuestMoneyPreview({songId, sources}: {songId?: string; sources?: boolean}) {
  const copy = useCopy();
  const [sample, setSample] = useState<MoneyData>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    void fetch('/api/demo/sample', {signal: request.signal, cache: 'no-store', credentials: 'omit'}).then(response => {
      if (!response.ok) throw new Error('Sample unavailable');
      return response.json();
    }).then(data => {
      if (!request.signal.aborted) setSample(data);
    }).catch(() => {
      if (!request.signal.aborted) setFailed(true);
    });
    return () => request.abort();
  }, []);

  const title = copy.t(songId ? 'money.work' : sources ? 'money.sources' : 'money.preview');
  return <MemberPage eyebrow={copy.t('money.demo')} title={title}
    description={!songId && !sources ? copy.t('money.previewDescription') : undefined}
    backHref={songId || sources ? memberPaths.moneyDemo : undefined}
    actions={<Button label={copy.t('common.signIn')} href={signInPath} />}>
    {failed && <Text role="alert">{copy.t('error.notFound')}</Text>}
    {!sample && !failed && <Text role="status">{copy.t('common.loading')}</Text>}
    {sample && (songId ? <SongDetail data={sample} id={songId} guest /> : sources ? <Sources data={sample} />
      : <VStack gap={6} width="100%">
        <MoneyOverview data={sample} guest />
        <Heading id="demo-songs" level={2}>{copy.t('money.songs')}</Heading>
        <Songs data={sample} guest />
      </VStack>)}
  </MemberPage>;
}
