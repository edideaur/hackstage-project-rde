import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {List, ListItem} from '@astryxdesign/core/List';
import {Selector} from '@astryxdesign/core/Selector';
import {Step, Stepper} from '@astryxdesign/core/Stepper';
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
  hasMemberCap?: boolean;
  form?: string;
  holderEligibility?: string;
  deadline?: string;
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

type ProxyDelivery = {
  state: 'prepared' | 'sent_by_member' | 'holder_confirmed' | 'expired';
  preparedAt: string;
  sentAt: string | null;
  confirmedAt: string | null;
  expiresAt: string;
  hasActiveToken: boolean;
  tokenExpiresAt: string | null;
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

async function copyValue(value: string, promptLabel: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    window.prompt(promptLabel, value);
    return false;
  }
}

function deliveryStep(delivery: ProxyDelivery | null, hasPrepared: boolean) {
  if (!delivery) return hasPrepared ? 0 : -1;
  if (delivery.state === 'holder_confirmed') return 3;
  if (delivery.state === 'expired') return 1;
  if (delivery.state === 'sent_by_member') return delivery.hasActiveToken ? 2 : 1;
  return 0;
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
  const [delivery, setDelivery] = useState<ProxyDelivery | null>(null);
  const [deliveryError, setDeliveryError] = useState('');
  const [isMarkingSent, setIsMarkingSent] = useState(false);
  const [isCreatingLink, setIsCreatingLink] = useState(false);
  const [confirmLink, setConfirmLink] = useState('');
  const [linkNotice, setLinkNotice] = useState('');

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

  async function refreshDelivery() {
    const response = await fetch(`/api/member/proxy/status?assemblyId=${encodeURIComponent(assemblyId)}`, {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const data = await response.json();
    if (!response.ok) throw new ApiError(data.message ?? copy.t('proxy.statusError'), response.status, data.code);
    setDelivery(data.delivery as ProxyDelivery | null);
  }

  useEffect(() => {
    if (!isSignedIn) {
      setDelivery(null);
      setConfirmLink('');
      return;
    }
    let active = true;
    fetch(`/api/member/proxy/status?assemblyId=${encodeURIComponent(assemblyId)}`, {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then(response => response.json())
      .then((data: {delivery?: ProxyDelivery | null}) => {
        if (active) setDelivery(data.delivery ?? null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [assemblyId, isSignedIn]);

  const deadlinePassed = proxyDeadline ? new Date(proxyDeadline).getTime() < Date.now() : false;
  const maxMembers = proxyRules.maxMembersPerHolder;
  const hasNoMemberCap = proxyRules.hasMemberCap === false;
  const isEsignConfigured = esign?.configured === true;
  const isEsignLoading = isSignedIn && esign === null;
  const provider = providerLabel(copy, esign);
  const completedAt = esign?.request?.completedAt ? copy.date(esign.request.completedAt) : null;
  const level = esign?.request?.signatureLevel ?? null;
  const activeStep = deliveryStep(delivery, prepared !== null);
  const isExpired = delivery?.state === 'expired';
  const isConfirmed = delivery?.state === 'holder_confirmed';
  const confirmUrl = confirmLink && typeof window !== 'undefined'
    ? new URL(confirmLink, window.location.origin).href
    : confirmLink;
  const whatsappText = confirmUrl
    ? copy.t('proxy.whatsappText', {
        name: holderName.trim() || copy.t('proxy.whatsappName'),
        title: assemblyTitle,
        society,
        url: confirmUrl,
      })
    : '';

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
      await refreshDelivery().catch(() => undefined);
    } catch (cause) {
      setError(copy.errorText(cause));
    } finally {
      setIsSaving(false);
    }
  }

  async function markSent() {
    setDeliveryError('');
    setIsMarkingSent(true);
    try {
      const response = await fetch('/api/member/proxy/sent', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({assemblyId}),
      });
      const data = await response.json();
      if (!response.ok) throw new ApiError(data.message ?? copy.t('proxy.sentError'), response.status, data.code);
      setDelivery(data.delivery as ProxyDelivery);
      setLinkNotice(copy.t('proxy.sentNotice'));
    } catch (cause) {
      setDeliveryError(copy.errorText(cause));
    } finally {
      setIsMarkingSent(false);
    }
  }

  async function createConfirmLink() {
    setDeliveryError('');
    setLinkNotice('');
    setIsCreatingLink(true);
    try {
      const response = await fetch('/api/member/proxy/holder-token', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({assemblyId}),
      });
      const data = await response.json();
      if (!response.ok) throw new ApiError(data.message ?? copy.t('proxy.linkError'), response.status, data.code);
      setConfirmLink(data.path as string);
      setDelivery(data.delivery as ProxyDelivery);
      setLinkNotice(copy.t('proxy.linkCreated'));
    } catch (cause) {
      setDeliveryError(copy.errorText(cause));
    } finally {
      setIsCreatingLink(false);
    }
  }

  async function copyConfirmLink() {
    if (!confirmUrl) return;
    const copied = await copyValue(confirmUrl, copy.t('proxy.copyLinkPrompt'));
    setLinkNotice(copy.t(copied ? 'proxy.linkCopied' : 'proxy.linkCopyManual'));
  }

  function shareOnWhatsApp() {
    if (!confirmUrl) return;
    window.open(`https://wa.me/?text=${encodeURIComponent(whatsappText)}`, '_blank', 'noopener,noreferrer');
    setLinkNotice(copy.t('proxy.whatsappOpened'));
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
                : hasNoMemberCap
                  ? copy.t('proxy.noMemberCap')
                  : copy.t('proxy.rulesFromStatute')}
            </Text>
            {proxyRules.note && <Text type="label" color="secondary">{proxyRules.note}</Text>}
            {proxyRules.form && <Text type="label" color="secondary">{copy.t('proxy.form', {form: proxyRules.form})}</Text>}
            {proxyRules.holderEligibility && <Text type="label" color="secondary">{copy.t('proxy.holderEligibility', {holder: proxyRules.holderEligibility})}</Text>}
            {proxyRules.deadline && <Text type="label" color="secondary">{copy.t('proxy.societyDeadline', {rule: proxyRules.deadline})}</Text>}
            <Text type="label" color="secondary">{copy.t('proxy.convocationDeadline', {date: copy.date(proxyDeadline)})}</Text>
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

              {activeStep >= 0 && (
                <Card padding={5} role="status">
                  <VStack gap={4} hAlign="start" width="100%">
                    <VStack gap={1} hAlign="start">
                      <Text size="lg" weight="semibold">{copy.t('proxy.trackTitle')}</Text>
                      <Text as="p" color="secondary">
                        {copy.t('proxy.trackIntro')}
                      </Text>
                    </VStack>

                    <Stepper
                      activeStep={activeStep}
                      orientation="vertical"
                      indicatorPosition="on-track"
                      label="Starea procurii">
                      <Step
                        step={0}
                        label={copy.t('proxy.stepPrepared')}
                        description={copy.t('proxy.stepPreparedDesc')}
                      />
                      <Step
                        step={1}
                        label={copy.t('proxy.stepSent')}
                        description={copy.t('proxy.stepSentDesc')}
                      />
                      <Step
                        step={2}
                        label={copy.t('proxy.stepLink')}
                        description={copy.t('proxy.stepLinkDesc')}
                      />
                      <Step
                        step={3}
                        label={copy.t('proxy.stepConfirmed')}
                        description={copy.t('proxy.stepConfirmedDesc')}
                      />
                    </Stepper>

                    {deliveryError && <Banner status="error" title={deliveryError} role="alert" />}

                    {isConfirmed && (
                      <Banner
                        status="success"
                        title={copy.t('proxy.confirmedBanner')}
                        description={copy.t('proxy.confirmedBannerBody', {
                          date: delivery?.confirmedAt
                            ? ` (${copy.date(delivery.confirmedAt)})`
                            : '',
                        })}
                      />
                    )}
                    {isExpired && (
                      <Banner
                        status="warning"
                        title="Termenul procurii a trecut"
                        description={copy.t('proxy.expiredBannerBody')}
                      />
                    )}

                    {delivery && delivery.state !== 'holder_confirmed' && !isExpired && (
                      <HStack gap={2} wrap="wrap" vAlign="center">
                        {delivery.state === 'prepared' && (
                          <Button
                            label={copy.t(isMarkingSent ? 'proxy.markingSent' : 'proxy.markSent')}
                            variant="primary"
                            isLoading={isMarkingSent}
                            isDisabled={isMarkingSent}
                            onClick={() => void markSent()}
                          />
                        )}
                        {delivery.state === 'sent_by_member' && (
                          <Button
                            label={isCreatingLink
                              ? copy.t('proxy.creatingLink')
                              : delivery.hasActiveToken
                                ? copy.t('proxy.createLink')
                                : 'Trimite linkul de confirmare mandatarului'}
                            variant={delivery.hasActiveToken ? 'secondary' : 'primary'}
                            isLoading={isCreatingLink}
                            isDisabled={isCreatingLink}
                            onClick={() => void createConfirmLink()}
                          />
                        )}
                        <Button
                          label={copy.t('proxy.refresh')}
                          size="sm"
                          onClick={() => {
                            setDeliveryError('');
                            void refreshDelivery().catch((cause: unknown) => {
                              setDeliveryError(copy.errorText(cause));
                            });
                          }}
                        />
                      </HStack>
                    )}

                    {delivery?.state === 'sent_by_member' && delivery.hasActiveToken && !confirmLink && (
                      <Text type="label" color="secondary">
                        {copy.t('proxy.activeLinkNote')}
                      </Text>
                    )}
                    {delivery?.state === 'sent_by_member' && !delivery.hasActiveToken && !confirmLink && (
                      <Text type="label" color="secondary">
                        {copy.t('proxy.nextStepLink')}
                      </Text>
                    )}

                    {confirmUrl && (
                      <Card padding={4} variant="muted">
                        <VStack gap={3} hAlign="start" width="100%">
                          <Text type="label" color="accent">Linkul de confirmare al mandatarului</Text>
                          <TextInput
                            label={copy.t('proxy.linkLabel')}
                            value={confirmUrl}
                            onChange={() => undefined}
                            isReadOnly
                            description={copy.t('proxy.linkValidUntil', {date: copy.date(delivery?.tokenExpiresAt ?? proxyDeadline)})}
                          />
                          <HStack gap={2} wrap="wrap" vAlign="center">
                            <Button label={copy.t('proxy.copyLink')} onClick={() => void copyConfirmLink()} />
                            <Button label="Trimite pe WhatsApp" onClick={shareOnWhatsApp} />
                          </HStack>
                          {linkNotice && <Text type="label" color="secondary" role="status">{linkNotice}</Text>}
                        </VStack>
                      </Card>
                    )}

                    {linkNotice && !confirmUrl && (
                      <Text type="label" color="secondary" role="status">{linkNotice}</Text>
                    )}

                    <Text type="label" color="secondary">
                      {copy.t('proxy.confirmDisclaimer')}
                    </Text>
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
