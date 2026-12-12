import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {Selector} from '@astryxdesign/core/Selector';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useEffect, useState} from 'react';
import {ApiError} from '../i18n/api-error';
import type {MessageKey} from '../i18n/messages/ro';
import {type Copy, useCopy} from '../i18n/provider';
import {memberPaths} from './navigation';
import {ProxyPdfDownload} from './proxy-pdf-download';
import {ProxyPrintSheet} from './proxy-print-sheet';
import {useMemberSession} from './session';

type ProxyRules = {
  maxMembersPerHolder?: number | null;
  note?: string;
  status?: string;
};

type AgendaItem = {
  id: string;
  order: number;
  title: string;
  myChoice: 'for' | 'against' | 'abstain' | null;
};

type PreparedProxy = {
  holderName: string;
  instructions: Record<string, string>;
  preparedAt: string;
};

type EsignRequest = {
  status: 'signing_requested' | 'signed_by_member' | 'failed';
  provider: string;
  signatureLevel: string | null;
  createdAt: string;
  completedAt: string | null;
};

type EsignState = {
  configured: boolean;
  provider: string | null;
  mock: boolean;
  request: EsignRequest | null;
  message?: string;
  fallbackSteps?: string[];
};

const choiceKeys: Record<string, MessageKey> = {
  for: 'assembly.choiceFor',
  against: 'assembly.choiceAgainst',
  abstain: 'assembly.choiceAbstain',
};

const signatureLevelKeys: Record<string, MessageKey> = {
  simple: 'proxy.signatureSimple',
  advanced: 'proxy.signatureAdvanced',
  qualified: 'proxy.signatureQualified',
};

function chosenInstructions(instructions: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(instructions)
      .filter(([, choice]) => choice !== 'none')
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}

function sameInstructions(a: Record<string, string>, b: Record<string, string>) {
  return JSON.stringify(chosenInstructions(a)) === JSON.stringify(chosenInstructions(b));
}

function providerLabel(copy: Copy, esign: EsignState | null) {
  if (!esign?.provider) return null;
  return esign.mock ? copy.t('proxy.mockProvider', {provider: esign.provider}) : esign.provider;
}

export function ProxyForm({
  assemblyId,
  assemblyTitle,
  assemblyDate,
  place,
  society,
  proxyDeadline,
  proxyRules,
  agenda,
}: {
  assemblyId: string;
  assemblyTitle: string;
  assemblyDate: string;
  place: string;
  society: string;
  proxyDeadline: string | null;
  proxyRules: ProxyRules;
  agenda: AgendaItem[];
}) {
  const copy = useCopy();
  const {isSignedIn, member} = useMemberSession();
  const [holderName, setHolderName] = useState('');
  const [instructions, setInstructions] = useState<Record<string, string>>(
    Object.fromEntries(agenda.filter(item => item.myChoice).map(item => [item.id, item.myChoice as string])),
  );
  const [prepared, setPrepared] = useState<PreparedProxy | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isEsigning, setIsEsigning] = useState(false);
  const [error, setError] = useState('');
  const [esignError, setEsignError] = useState('');
  const [esign, setEsign] = useState<EsignState | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    if (!isSignedIn) {
      setEsign(null);
      return;
    }
    let active = true;
    fetch(`/api/member/esign/proxy?assemblyId=${encodeURIComponent(assemblyId)}`, {credentials: 'same-origin'})
      .then(response => response.json())
      .then((data: EsignState) => {
        if (active) setEsign(data);
      })
      .catch(() => {
        if (active) setEsign({configured: false, provider: null, mock: false, request: null});
      });
    return () => {
      active = false;
    };
  }, [assemblyId, isSignedIn]);

  useEffect(() => {
    if (!isSignedIn) return;
    let active = true;
    fetch(`/api/member/proxy?assemblyId=${encodeURIComponent(assemblyId)}`, {credentials: 'same-origin'})
      .then(response => response.json())
      .then((data: {proxy?: PreparedProxy | null}) => {
        if (!active || !data.proxy) return;
        setPrepared(data.proxy);
        setHolderName(data.proxy.holderName);
        setInstructions(data.proxy.instructions);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [assemblyId, isSignedIn]);

  const deadlinePassed = proxyDeadline ? new Date(proxyDeadline).getTime() < Date.now() : false;
  const maxMembers = proxyRules.maxMembersPerHolder;
  const isEsignConfigured = esign?.configured === true;
  const isEsignLoading = isSignedIn && esign === null;
  const provider = providerLabel(copy, esign);
  const completedAt = esign?.request?.completedAt ? copy.date(esign.request.completedAt) : null;
  const level = esign?.request?.signatureLevel ?? null;

  async function persist(): Promise<PreparedProxy> {
    const response = await fetch('/api/member/proxy', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        assemblyId,
        holderName,
        instructions: chosenInstructions(instructions),
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new ApiError(data.message, response.status, data.code);
    return data.proxy as PreparedProxy;
  }

  async function save() {
    setError('');
    setIsSaving(true);
    try {
      setPrepared(await persist());
    } catch (cause) {
      setError(copy.errorText(cause));
    } finally {
      setIsSaving(false);
    }
  }

  async function startEsign() {
    setError('');
    setEsignError('');
    setIsEsigning(true);
    try {
      // The provider must receive the current form, not a stale prepared record.
      if (!prepared || prepared.holderName !== holderName.trim() || !sameInstructions(instructions, prepared.instructions)) {
        setPrepared(await persist());
      }

      const response = await fetch('/api/member/esign/proxy', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({assemblyId}),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 503) {
          setEsign(current => ({
            configured: false,
            provider: null,
            mock: false,
            request: current?.request ?? null,
            message: data.message,
            fallbackSteps: data.fallbackSteps,
          }));
        }
        throw new ApiError(data.message, response.status, data.code);
      }

      setEsign(current => ({
        configured: true,
        provider: data.provider,
        mock: data.mock === true,
        request: data.request ?? current?.request ?? null,
      }));
      if (typeof data.signingUrl === 'string') window.location.assign(data.signingUrl);
    } catch (cause) {
      setEsignError(copy.errorText(cause));
    } finally {
      setIsEsigning(false);
    }
  }

  const levelText = level === 'qualified'
    ? copy.t('proxy.esignLevelQualified', {provider: provider ?? esign?.request?.provider ?? ''})
    : level
      ? copy.t('proxy.esignLevelOther', {level: signatureLevelKeys[level] ? copy.t(signatureLevelKeys[level]) : level})
      : copy.t('proxy.esignLevelUnknown');

  return (
    <>
      <Card padding={6}>
        <VStack gap={5} hAlign="start" width="100%">
          <HStack gap={2} vAlign="center">
            <Icon icon="check" size="lg" />
            <VStack gap={0.5} hAlign="start">
              <Text size="lg" weight="semibold">{copy.t('proxy.title')}</Text>
              <Text color="secondary">{copy.t('proxy.description')}</Text>
            </VStack>
          </HStack>

          <VStack gap={1} hAlign="start">
            <Text type="label" color="accent">{copy.t('proxy.rules', {society})}</Text>
            <Text as="p">
              {maxMembers
                ? copy.t('proxy.maxMembers', {count: maxMembers})
                : copy.t('proxy.rulesFromStatute')}
            </Text>
            {proxyRules.note && <Text type="label" color="secondary">{proxyRules.note}</Text>}
            <Text type="label" color="secondary">{copy.t('proxy.deadline', {date: copy.date(proxyDeadline)})}</Text>
            {deadlinePassed && (
              <Banner status="warning" title={copy.t('proxy.deadlinePassedTitle')} description={copy.t('proxy.deadlinePassedBody')} />
            )}
          </VStack>

          {!isSignedIn ? (
            <HStack gap={2} wrap="wrap" vAlign="center">
              <Text color="secondary">{copy.t('proxy.signIn')}</Text>
              <Button label={copy.t('common.signIn')} size="sm" href={memberPaths.join} />
            </HStack>
          ) : (
            <>
              {error && <Banner status="error" title={error} role="alert" />}
              {esignError && <Banner status="error" title={esignError} role="alert" />}

              {esign?.request?.status === 'signed_by_member' && (
                <Banner
                  status="success"
                  title={copy.t('proxy.esignSignedTitle')}
                  description={copy.t('proxy.esignSignedBody', {
                    provider: provider ?? esign.request.provider,
                    completed: completedAt ? ` (${completedAt})` : '',
                    level: levelText,
                  })}
                />
              )}
              {esign?.request?.status === 'signing_requested' && (
                <Banner
                  status="info"
                  title={copy.t('proxy.esignRequestedTitle')}
                  description={copy.t('proxy.esignRequestedBody', {provider: provider ?? esign.request.provider})}
                />
              )}
              {esign?.request?.status === 'failed' && (
                <Banner
                  status="warning"
                  title={copy.t('proxy.esignFailedTitle')}
                  description={copy.t('proxy.esignFailedBody')}
                />
              )}

              <TextInput
                label={copy.t('proxy.holderLabel')}
                value={holderName}
                onChange={setHolderName}
                placeholder={copy.t('proxy.holderPlaceholder')}
                description={copy.t('proxy.holderDescription')}
                isRequired
                controlStyle={{minHeight: 'var(--spacing-11)'}}
              />

              <VStack gap={3} hAlign="start" width="100%">
                <Text type="label" color="accent">{copy.t('proxy.instructions')}</Text>
                {agenda.map(item => (
                  <Selector
                    key={item.id}
                    label={`${item.order}. ${item.title}`}
                    value={instructions[item.id] ?? 'none'}
                    onChange={value => setInstructions({...instructions, [item.id]: value ?? 'none'})}
                    options={[
                      {value: 'for', label: copy.t('assembly.choiceFor')},
                      {value: 'against', label: copy.t('assembly.choiceAgainst')},
                      {value: 'abstain', label: copy.t('assembly.choiceAbstain')},
                      {value: 'none', label: copy.t('proxy.none')},
                    ]}
                  />
                ))}
              </VStack>

              {prepared && (
                <Card padding={4} variant="muted" role="status">
                  <VStack gap={2} hAlign="start">
                    <Text type="label" color="accent">{copy.t('proxy.preview')}</Text>
                    <Text weight="semibold">{society} · {holderName}</Text>
                    <Text type="label" color="secondary">
                      {copy.t('proxy.preparedAt', {date: copy.date(prepared.preparedAt)})}
                    </Text>
                    {agenda.map(item => (
                      <Text key={item.id} color="secondary">
                        {copy.t('proxy.itemLine', {
                          order: item.order,
                          title: item.title,
                          choice: choiceKeys[instructions[item.id]]
                            ? copy.t(choiceKeys[instructions[item.id]])
                            : copy.t('proxy.noInstruction'),
                        })}
                      </Text>
                    ))}
                  </VStack>
                </Card>
              )}

              <HStack gap={2} wrap="wrap" vAlign="center">
                <Button
                  label={copy.t(isEsigning ? 'proxy.esignStarting' : 'proxy.esignStart')}
                  variant={isEsignConfigured ? 'primary' : 'secondary'}
                  isLoading={isEsigning}
                  isDisabled={!isEsignConfigured || holderName.trim().length < 2}
                  tooltip={copy.t(isEsignConfigured ? 'proxy.esignTooltipOn' : 'proxy.esignTooltipOff')}
                  onClick={() => void startEsign()}
                />
                <Button
                  label={copy.t(isSaving
                    ? 'proxy.saving'
                    : prepared
                      ? 'proxy.update'
                      : 'proxy.save')}
                  variant={isEsignConfigured ? 'secondary' : 'primary'}
                  isDisabled={isSaving || holderName.trim().length < 2}
                  onClick={() => void save()}
                />
                <Button
                  label={copy.t('proxy.printSavePdf')}
                  onClick={() => setIsPrinting(true)}
                />
              </HStack>

              <ProxyPdfDownload
                assemblyId={assemblyId}
                society={society}
                holderName={holderName}
                instructions={instructions}
                proxyDeadline={proxyDeadline}
              />

              <Text type="label" color="secondary" role="status">
                {isEsignLoading
                  ? copy.t('proxy.esignLoading')
                  : isEsignConfigured
                    ? copy.t('proxy.esignConfigured', {provider: provider ?? ''})
                    : copy.t('proxy.esignNotConfigured')}
              </Text>

              <Text type="label" color="secondary">
                {esign?.message || copy.t('proxy.esignFallback')}
              </Text>
            </>
          )}

          <Card padding={4} variant="muted">
            <VStack gap={3} hAlign="start" width="100%">
              <Text type="label" color="accent">{copy.t('proxy.printTitle')}</Text>
              <Text as="p" color="secondary">{copy.t('proxy.printBody')}</Text>
              <List listStyle="decimal">
                <ListItem label={copy.t('proxy.printStep1')} />
                <ListItem label={copy.t('proxy.printStep2')} />
                <ListItem label={copy.t('proxy.printStep3')} />
              </List>
              <HStack gap={2} wrap="wrap" vAlign="center">
                <Button label={copy.t('proxy.print')} onClick={() => setIsPrinting(true)} />
              </HStack>
              <Text type="label" color="secondary">{copy.t('proxy.printNotDoing')}</Text>
            </VStack>
          </Card>
        </VStack>
      </Card>

      {isPrinting && (
        <ProxyPrintSheet
          society={society}
          memberName={member?.name ?? null}
          holderName={holderName}
          assemblyTitle={assemblyTitle}
          date={assemblyDate}
          place={place}
          proxyDeadline={proxyDeadline}
          agenda={agenda}
          instructions={instructions}
          onClose={() => setIsPrinting(false)}
        />
      )}
    </>
  );
}
