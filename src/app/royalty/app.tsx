import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Selector} from '@astryxdesign/core/Selector';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useEffect, useRef, useState} from 'react';
import {useLocation, useNavigate} from 'react-router';
import type {MoneyData, Workspace} from '../../shared/royalty';
import {useCopy, type MessageKey} from '../i18n/provider';
import {memberPaths} from '../members/navigation';
import {useMemberSession} from '../members/session';
import {MemberPage} from '../members/ui';
import {IssueList, SongDetail, Songs, Sources} from './catalogue';
import {royaltyRequest, workspacePreferenceKey} from './data';
import {MoneyOverview} from './overview';
import {MoneySettings} from './settings';

type View = 'home' | 'songs' | 'song' | 'issues' | 'settings' | 'sources';
const titles: Record<View, MessageKey> = {
  home: 'money.title', songs: 'money.songs', song: 'money.work', issues: 'money.issues',
  settings: 'money.settings', sources: 'money.sources',
};
type Workspaces = {workspaces: Workspace[]; demo: boolean; id?: string};

export default function MoneyApp({view, songId}: {view: View; songId?: string}) {
  const copy = useCopy();
  const {member, isLoading} = useMemberSession();
  if (!member) return <MemberPage eyebrow={copy.t('money.eyebrow')} title={copy.t(titles[view])} description={copy.t('money.description')}>
    {isLoading ? <Text role="status">{copy.t('common.loading')}</Text>
      : <Button label={copy.t('common.signIn')} variant="primary" href={memberPaths.join} />}
  </MemberPage>;
  return <WorkspaceArea key={member.id} memberId={member.id} view={view} songId={songId} />;
}

function WorkspaceArea({memberId, view, songId}: {memberId: string; view: View; songId?: string}) {
  const copy = useCopy();
  const navigate = useNavigate();
  const {search} = useLocation();
  const personalRequested = new URLSearchParams(search).get('context') === 'personal';
  const storageKey = workspacePreferenceKey(memberId);
  const [inventory, setInventory] = useState<Workspaces>();
  const [workspaceId, setWorkspaceId] = useState<string>(() => sessionStorage.getItem(storageKey) ?? '');
  const [data, setData] = useState<MoneyData>();
  const [error, setError] = useState<unknown>();
  const [retry, setRetry] = useState(0);
  const [dataRevision, setDataRevision] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'label' | 'publisher'>('label');
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<unknown>();
  const recordedHome = useRef(false);

  useEffect(() => {
    if (view !== 'home' || recordedHome.current) return;
    recordedHome.current = true;
    void fetch('/api/member/event', {
      method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({kind: 'home_visit'}),
    }).catch(() => undefined);
  }, [view]);

  useEffect(() => {
    const request = new AbortController();
    async function init() {
      const current = await royaltyRequest<Workspaces>('workspaces', 'GET', undefined, request.signal);
      const loaded = current.workspaces.some(workspace => workspace.kind === 'artist_self') ? current
        : await royaltyRequest<Workspaces>('workspaces', 'POST', {kind: 'artist_self'}, request.signal);
      if (request.signal.aborted) return;
      setInventory(loaded);
      setWorkspaceId(id => !personalRequested && loaded.workspaces.some(workspace => workspace.id === id)
        ? id : loaded.workspaces.find(workspace => workspace.kind === 'artist_self')?.id ?? '');
    }
    void init().catch(cause => { if (!request.signal.aborted) setError(cause); });
    return () => request.abort();
  }, [memberId, retry, personalRequested]);

  useEffect(() => {
    if (!workspaceId || !inventory) return;
    const request = new AbortController();
    void royaltyRequest<MoneyData>(`dashboard?workspace=${encodeURIComponent(workspaceId)}`, 'GET', undefined, request.signal)
      .then(result => { if (!request.signal.aborted) setData(result); })
      .catch(cause => { if (!request.signal.aborted) setError(cause); });
    return () => request.abort();
  }, [workspaceId, inventory, dataRevision]);

  function choose(id: string) {
    setError(undefined);
    setWorkspaceId(id);
    sessionStorage.setItem(storageKey, id);
    if (view === 'song') void navigate(memberPaths.songs);
  }

  async function create() {
    setBusy(true);
    setCreateError(undefined);
    try {
      const result = await royaltyRequest<Workspaces>('workspaces', 'POST', {kind, name});
      setInventory(result);
      if (result.id) choose(result.id);
      setShowCreate(false);
      setName('');
    } catch (cause) {
      setCreateError(cause);
    } finally {
      setBusy(false);
    }
  }

  const current = data?.workspace.id === workspaceId ? data : undefined;
  return <MemberPage eyebrow={copy.t('money.eyebrow')} title={copy.t(titles[view])}
    backHref={view === 'song' ? memberPaths.songs : undefined}
    actions={inventory && <HStack gap={2} vAlign="center" wrap="wrap" aria-label={copy.t('money.workspace')}>
      <Selector label={copy.t('money.workspace')} isLabelHidden value={workspaceId || undefined}
        options={inventory.workspaces.map(workspace => ({value: workspace.id,
          label: workspace.kind === 'artist_self' ? copy.t('money.personal')
            : `${workspace.name} · ${copy.t(workspace.role === 'owner' ? 'money.ownerRole' : 'money.analystRole')}`}))}
        onChange={id => { if (id) choose(id); }} />
      {view !== 'settings' && <Button label={copy.t('money.openSettings')} href={memberPaths.moneySettings} />}
      <Button label={copy.t('money.create')} variant="ghost" aria-expanded={showCreate} onClick={() => setShowCreate(!showCreate)} />
    </HStack>}>
    {showCreate && <Card padding={5} width="100%">
      <VStack gap={3} hAlign="start">
        <TextInput value={name} onChange={value => setName(value.slice(0, 100))} label={copy.t('money.name')} />
        <Selector value={kind} label={copy.t('money.kind')} onChange={value => setKind(value === 'publisher' ? 'publisher' : 'label')}
          options={[{value: 'label', label: copy.t('money.label')}, {value: 'publisher', label: copy.t('money.publisher')}]}/>
        {Boolean(createError) && <Text role="alert">{copy.errorText(createError)}</Text>}
        <Button label={copy.t('money.create')} variant="primary" isDisabled={busy || !name.trim()} onClick={() => void create()} />
      </VStack>
    </Card>}
    {Boolean(error) && <VStack gap={2}>
      <Banner status="error" title={copy.errorText(error)} />
      <Button label={copy.t('money.retry')} onClick={() => {
        setError(undefined);
        setRetry(value => value + 1);
        setDataRevision(value => value + 1);
      }} />
    </VStack>}
    {!current && !error && <Text role="status">{copy.t('common.loading')}</Text>}
    {current && <VStack key={current.workspace.id} width="100%" gap={6}>
      {view === 'home' && <MoneyOverview data={current} />}
      {view === 'songs' && <Songs data={current} />}
      {view === 'song' && songId && <SongDetail data={current} id={songId} />}
      {view === 'issues' && <IssueList data={current} />}
      {view === 'sources' && <Sources data={current} />}
      {view === 'settings' && <MoneySettings data={current} demo={inventory?.demo === true} memberId={memberId}
        reload={() => setDataRevision(value => value + 1)} />}
    </VStack>}
  </MemberPage>;
}
