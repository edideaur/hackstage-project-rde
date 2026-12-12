import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Selector} from '@astryxdesign/core/Selector';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useEffect, useState} from 'react';
import {ApiError} from '../i18n/api-error';
import type {MessageKey} from '../i18n/messages/ro';
import {useCopy} from '../i18n/provider';
import {memberPaths} from './navigation';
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

const choiceKeys: Record<string, MessageKey> = {
  for: 'assembly.choiceFor',
  against: 'assembly.choiceAgainst',
  abstain: 'assembly.choiceAbstain',
};

export function ProxyForm({
  assemblyId,
  society,
  proxyDeadline,
  proxyRules,
  agenda,
}: {
  assemblyId: string;
  society: string;
  proxyDeadline: string | null;
  proxyRules: ProxyRules;
  agenda: AgendaItem[];
}) {
  const copy = useCopy();
  const {isSignedIn} = useMemberSession();
  const [holderName, setHolderName] = useState('');
  const [instructions, setInstructions] = useState<Record<string, string>>(
    Object.fromEntries(agenda.filter(item => item.myChoice).map(item => [item.id, item.myChoice as string])),
  );
  const [prepared, setPrepared] = useState<PreparedProxy | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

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

  async function save() {
    setError('');
    setIsSaving(true);
    try {
      const response = await fetch('/api/member/proxy', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          assemblyId,
          holderName,
          instructions: Object.fromEntries(
            Object.entries(instructions).filter(([, choice]) => choice !== 'none'),
          ),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new ApiError(data.message, response.status, data.code);
      setPrepared(data.proxy);
    } catch (cause) {
      setError(copy.errorText(cause));
    } finally {
      setIsSaving(false);
    }
  }

  return (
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
                label={copy.t(isSaving
                  ? 'proxy.saving'
                  : prepared
                    ? 'proxy.update'
                    : 'proxy.save')}
                variant="primary"
                isDisabled={isSaving || holderName.trim().length < 2}
                onClick={() => void save()}
              />
            </HStack>

            <Text type="label" color="secondary">{copy.t('proxy.steps')}</Text>
          </>
        )}
      </VStack>
    </Card>
  );
}
