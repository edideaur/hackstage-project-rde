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

const choiceLabels: Record<string, string> = {
  for: 'Pentru',
  against: 'Împotrivă',
  abstain: 'Abținere',
};

const signatureLevelLabels: Record<string, string> = {
  simple: 'semnătură electronică simplă',
  advanced: 'semnătură electronică avansată',
  qualified: 'semnătură electronică calificată',
};

function formatDate(value: string | null) {
  if (!value) return 'Neconfirmat';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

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

function providerLabel(esign: EsignState | null) {
  if (!esign?.provider) return null;
  return esign.mock ? `${esign.provider} (mod demonstrativ)` : esign.provider;
}

async function copyValue(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    window.prompt('Copiază linkul', value);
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
    if (!response.ok) throw new Error(data.message ?? 'Starea procurii nu a putut fi încărcată.');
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
  const provider = providerLabel(esign);
  const completedAt = esign?.request?.completedAt ? formatDate(esign.request.completedAt) : null;
  const level = esign?.request?.signatureLevel ?? null;
  const activeStep = deliveryStep(delivery, prepared !== null);
  const isExpired = delivery?.state === 'expired';
  const isConfirmed = delivery?.state === 'holder_confirmed';
  const confirmUrl = confirmLink && typeof window !== 'undefined'
    ? new URL(confirmLink, window.location.origin).href
    : confirmLink;
  const whatsappText = confirmUrl
    ? `${holderName.trim() || 'Bună'}, te-am desemnat mandatar pentru „${assemblyTitle}” (${society}). Confirmă aici că ai fost desemnat: ${confirmUrl}`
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
    if (!response.ok) throw new Error(data.message ?? 'Formularul nu a putut fi pregătit.');
    return data.proxy as PreparedProxy;
  }

  async function save() {
    setError('');
    setIsSaving(true);
    try {
      setPrepared(await persist());
      await refreshDelivery().catch(() => undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Formularul nu a putut fi pregătit.');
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
      if (!response.ok) throw new Error(data.message ?? 'Trimiterea nu a putut fi marcată.');
      setDelivery(data.delivery as ProxyDelivery);
      setLinkNotice('Ai marcat că ai trimis procura. Poți genera acum linkul de confirmare pentru mandatar.');
    } catch (cause) {
      setDeliveryError(cause instanceof Error ? cause.message : 'Trimiterea nu a putut fi marcată.');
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
      if (!response.ok) throw new Error(data.message ?? 'Linkul de confirmare nu a putut fi creat.');
      setConfirmLink(data.path as string);
      setDelivery(data.delivery as ProxyDelivery);
      setLinkNotice('Linkul a fost creat. Copiază-l și trimite-l mandatarului; Quorum nu îl trimite în locul tău. Un link funcționează o singură dată.');
    } catch (cause) {
      setDeliveryError(cause instanceof Error ? cause.message : 'Linkul de confirmare nu a putut fi creat.');
    } finally {
      setIsCreatingLink(false);
    }
  }

  async function copyConfirmLink() {
    if (!confirmUrl) return;
    const copied = await copyValue(confirmUrl);
    setLinkNotice(copied
      ? 'Linkul a fost copiat. Trimite-l mandatarului pe canalul vostru obișnuit.'
      : 'Copiază linkul din fereastra care s-a deschis.');
  }

  function shareOnWhatsApp() {
    if (!confirmUrl) return;
    window.open(`https://wa.me/?text=${encodeURIComponent(whatsappText)}`, '_blank', 'noopener,noreferrer');
    setLinkNotice('WhatsApp s-a deschis într-o filă nouă. Verifică mesajul înainte să îl trimiți.');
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
        throw new Error(data.message ?? 'Semnarea electronică nu a putut fi pornită.');
      }

      setEsign(current => ({
        configured: true,
        provider: data.provider,
        mock: data.mock === true,
        request: data.request ?? current?.request ?? null,
      }));
      if (typeof data.signingUrl === 'string') window.location.assign(data.signingUrl);
    } catch (cause) {
      setEsignError(cause instanceof Error ? cause.message : 'Semnarea electronică nu a putut fi pornită.');
    } finally {
      setIsEsigning(false);
    }
  }

  return (
    <>
      <Card padding={6}>
        <VStack gap={5} hAlign="start" width="100%">
          <HStack gap={2} vAlign="center">
            <Icon icon="check" size="lg" />
            <VStack gap={0.5} hAlign="start">
              <Text size="lg" weight="semibold">Nu poți participa în persoană?</Text>
              <Text color="secondary">Pregătește o procură pe care o semnezi și o trimiți tu mandatarului.</Text>
            </VStack>
          </HStack>

          <VStack gap={1} hAlign="start">
            <Text type="label" color="accent">Regulile {society}</Text>
            <Text as="p">
              {maxMembers
                ? `Un mandatar poate reprezenta cel mult ${maxMembers} ${maxMembers === 1 ? 'membru' : 'membri'}.`
                : hasNoMemberCap
                  ? 'Statutul nu prevede un număr maxim de membri pe mandatar.'
                  : 'Regulile de procură se confirmă din statutul societății.'}
            </Text>
            {proxyRules.note && <Text type="label" color="secondary">{proxyRules.note}</Text>}
            {proxyRules.form && <Text type="label" color="secondary">Forma cerută: {proxyRules.form}.</Text>}
            {proxyRules.holderEligibility && <Text type="label" color="secondary">Cine poate fi mandatar: {proxyRules.holderEligibility}.</Text>}
            {proxyRules.deadline && <Text type="label" color="secondary">Regula societății: {proxyRules.deadline}.</Text>}
            <Text type="label" color="secondary">Termenul din convocator: {formatDate(proxyDeadline)}</Text>
            {deadlinePassed && (
              <Banner
                status="warning"
                title="Termenul afișat a trecut"
                description="Verifică convocatorul oficial înainte să trimiți procura. Societatea poate avea alt termen."
              />
            )}
          </VStack>

          {!isSignedIn ? (
            <HStack gap={2} wrap="wrap" vAlign="center">
              <Text color="secondary">Intră în cont ca să pregătești formularul.</Text>
              <Button label="Intră în cont" size="sm" href={memberPaths.join} />
            </HStack>
          ) : (
            <>
              {error && <Banner status="error" title={error} role="alert" />}
              {esignError && <Banner status="error" title={esignError} role="alert" />}

              {esign?.request?.status === 'signed_by_member' && (
                <Banner
                  status="success"
                  title="Ai semnat electronic procura"
                  description={`${provider ?? esign.request.provider} a confirmat semnarea${completedAt ? ` la ${completedAt}` : ''}. ${
                    level === 'qualified'
                      ? `Semnătura calificată a fost confirmată de ${provider ?? esign.request.provider}.`
                      : level
                        ? `Nivelul confirmat este ${signatureLevelLabels[level] ?? level}.`
                        : 'Nivelul semnăturii nu a fost confirmat ca fiind calificat.'
                  } Trimite documentul semnat mandatarului până la termen.`}
                />
              )}
              {esign?.request?.status === 'signing_requested' && (
                <Banner
                  status="info"
                  title="Cerere de semnare trimisă"
                  description={`Finalizează semnarea în fereastra furnizorului ${
                    provider ?? esign.request.provider
                  }. Quorum nu vede și nu păstrează documentul semnat.`}
                />
              )}
              {esign?.request?.status === 'failed' && (
                <Banner
                  status="warning"
                  title="Semnarea electronică nu s-a finalizat"
                  description="Poți încerca din nou sau poți folosi oricând varianta tipărită, semnată cu pixul."
                />
              )}

              <TextInput
                label="Numele mandatarului tău"
                value={holderName}
                onChange={setHolderName}
                placeholder="Persoana în care ai încredere"
                description="Quorum nu contactează mandatarul și nu trimite procura în locul tău."
                isRequired
                controlStyle={{minHeight: 'var(--spacing-11)'}}
              />

              <VStack gap={3} hAlign="start" width="100%">
                <Text type="label" color="accent">Instrucțiunile tale pentru fiecare punct</Text>
                {agenda.map(item => (
                  <Selector
                    key={item.id}
                    label={`${item.order}. ${item.title}`}
                    value={instructions[item.id] ?? 'none'}
                    onChange={value => setInstructions({...instructions, [item.id]: value ?? 'none'})}
                    options={[
                      {value: 'for', label: 'Pentru'},
                      {value: 'against', label: 'Împotrivă'},
                      {value: 'abstain', label: 'Abținere'},
                      {value: 'none', label: 'Fără instrucțiune'},
                    ]}
                  />
                ))}
              </VStack>

              {prepared && (
                <Card padding={4} variant="muted" role="status">
                  <VStack gap={2} hAlign="start">
                    <Text type="label" color="accent">Previzualizare formular pregătit</Text>
                    <Text weight="semibold">{society} · {holderName}</Text>
                    <Text type="label" color="secondary">
                      Pregătit la {formatDate(prepared.preparedAt)}. Quorum a înregistrat doar că ai pregătit formularul.
                    </Text>
                    {agenda.map(item => (
                      <Text key={item.id} color="secondary">
                        {item.order}. {item.title} — {choiceLabels[instructions[item.id]] ?? 'fără instrucțiune'}
                      </Text>
                    ))}
                  </VStack>
                </Card>
              )}

              {activeStep >= 0 && (
                <Card padding={5} role="status">
                  <VStack gap={4} hAlign="start" width="100%">
                    <VStack gap={1} hAlign="start">
                      <Text size="lg" weight="semibold">Urmărește procura pregătită</Text>
                      <Text as="p" color="secondary">
                        Quorum nu ține, nu primește, nu transmite și nu verifică procura semnată.
                        Starea de mai jos vine din acțiunile tale și din confirmarea autodeclarată a mandatarului.
                      </Text>
                    </VStack>

                    <Stepper
                      activeStep={activeStep}
                      orientation="vertical"
                      indicatorPosition="on-track"
                      label="Starea procurii">
                      <Step
                        step={0}
                        label="Pregătită"
                        description="Formularul este pregătit în contul tău. Îl poți semna electronic sau tipări."
                      />
                      <Step
                        step={1}
                        label="Trimisă de tine"
                        description="Ai marcat că ai semnat și ai trimis procura mandatarului. Quorum nu vede documentul."
                      />
                      <Step
                        step={2}
                        label="Link de confirmare trimis"
                        description="Ai creat un link unic pe care îl trimiți mandatarului. Linkul nu poate fi afișat din nou."
                      />
                      <Step
                        step={3}
                        label="Confirmată de mandatar"
                        description="Mandatarul a confirmat, printr-un link unic, că a fost desemnat. Confirmarea este autodeclarată."
                      />
                    </Stepper>

                    {deliveryError && <Banner status="error" title={deliveryError} role="alert" />}

                    {isConfirmed && (
                      <Banner
                        status="success"
                        title="Mandatarul a confirmat"
                        description={`Confirmarea a fost înregistrată${delivery?.confirmedAt ? ` la ${formatDate(delivery.confirmedAt)}` : ''}. Quorum nu a primit și nu a verificat procura semnată.`}
                      />
                    )}
                    {isExpired && (
                      <Banner
                        status="warning"
                        title="Termenul procurii a trecut"
                        description="Nu mai poți marca trimiterea sau crea un link de confirmare pentru această adunare. Verifică termenul din convocatorul oficial."
                      />
                    )}

                    {delivery && delivery.state !== 'holder_confirmed' && !isExpired && (
                      <HStack gap={2} wrap="wrap" vAlign="center">
                        {delivery.state === 'prepared' && (
                          <Button
                            label={isMarkingSent ? 'Se marchează…' : 'Am trimis procura'}
                            variant="primary"
                            isLoading={isMarkingSent}
                            isDisabled={isMarkingSent}
                            onClick={() => void markSent()}
                          />
                        )}
                        {delivery.state === 'sent_by_member' && (
                          <Button
                            label={isCreatingLink
                              ? 'Se creează linkul…'
                              : delivery.hasActiveToken
                                ? 'Creează un link nou de confirmare'
                                : 'Trimite linkul de confirmare mandatarului'}
                            variant={delivery.hasActiveToken ? 'secondary' : 'primary'}
                            isLoading={isCreatingLink}
                            isDisabled={isCreatingLink}
                            onClick={() => void createConfirmLink()}
                          />
                        )}
                        <Button
                          label="Reîmprospătează starea"
                          size="sm"
                          onClick={() => {
                            setDeliveryError('');
                            void refreshDelivery().catch((cause: unknown) => {
                              setDeliveryError(cause instanceof Error ? cause.message : 'Starea nu a putut fi reîncărcată.');
                            });
                          }}
                        />
                      </HStack>
                    )}

                    {delivery?.state === 'sent_by_member' && delivery.hasActiveToken && !confirmLink && (
                      <Text type="label" color="secondary">
                        Există deja un link activ, dar nu îl putem afișa din nou. Dacă l-ai pierdut,
                        creează un link nou: linkul vechi devine invalid.
                      </Text>
                    )}
                    {delivery?.state === 'sent_by_member' && !delivery.hasActiveToken && !confirmLink && (
                      <Text type="label" color="secondary">
                        Următorul pas: creează linkul unic și trimite-l mandatarului. Quorum nu trimite
                        nimic în locul tău.
                      </Text>
                    )}

                    {confirmUrl && (
                      <Card padding={4} variant="muted">
                        <VStack gap={3} hAlign="start" width="100%">
                          <Text type="label" color="accent">Linkul de confirmare al mandatarului</Text>
                          <TextInput
                            label="Link unic, valabil o singură dată"
                            value={confirmUrl}
                            onChange={() => undefined}
                            isReadOnly
                            description={`Valabil până la ${formatDate(delivery?.tokenExpiresAt ?? proxyDeadline)}. Trimite-l doar mandatarului.`}
                          />
                          <HStack gap={2} wrap="wrap" vAlign="center">
                            <Button label="Copiază linkul" onClick={() => void copyConfirmLink()} />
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
                      Confirmarea mandatarului este o autodeclarație, nu o verificare făcută de Quorum.
                      Nu stocăm procura semnată, un scan, CNP-ul sau datele de contact ale mandatarului.
                    </Text>
                  </VStack>
                </Card>
              )}

              <HStack gap={2} wrap="wrap" vAlign="center">
                <Button
                  label={isEsigning ? 'Se deschide furnizorul…' : 'Semnează electronic'}
                  variant={isEsignConfigured ? 'primary' : 'secondary'}
                  isLoading={isEsigning}
                  isDisabled={!isEsignConfigured || holderName.trim().length < 2}
                  tooltip={isEsignConfigured
                    ? 'Deschide pagina furnizorului de semnare electronică.'
                    : 'Semnarea electronică nu este configurată. Folosește varianta tipărită.'}
                  onClick={() => void startEsign()}
                />
                <Button
                  label={isSaving ? 'Se pregătește…' : prepared ? 'Actualizează formularul' : 'Pregătește formularul'}
                  variant={isEsignConfigured ? 'secondary' : 'primary'}
                  isDisabled={isSaving || holderName.trim().length < 2}
                  onClick={() => void save()}
                />
                <Button
                  label="Printează / salvează ca PDF"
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
                  ? 'Se verifică dacă există un furnizor de semnare electronică…'
                  : isEsignConfigured
                    ? `Furnizor de semnare electronică: ${provider}. Semnarea se face pe pagina furnizorului; Quorum nu primește documentul semnat.`
                    : 'Semnarea electronică nu este configurată acum. Varianta tipărită de mai jos rămâne disponibilă.'}
              </Text>

              <Text type="label" color="secondary">
                {esign?.message || 'Poți oricând printa procura, o poți semna cu pixul și o poți trimite mandatarului până la termen. Quorum nu este furnizor de servicii de încredere calificat, nu primește procura semnată și nu o trimite societății.'}
              </Text>
            </>
          )}

          <Card padding={4} variant="muted">
            <VStack gap={3} hAlign="start" width="100%">
              <Text type="label" color="accent">Varianta tipărită, mereu disponibilă</Text>
              <Text as="p" color="secondary">
                Dacă preferi sau dacă semnarea electronică nu este configurată, tipărește procura,
                semneaz-o cu pixul și trimite-o mandatarului până la termen. Poți salva și un PDF
                din fereastra de tipărire.
              </Text>
              <List listStyle="decimal">
                <ListItem label="Printează procura sau salveaz-o ca PDF." />
                <ListItem label="Semneaz-o în original, cu pixul, pe ultima pagină." />
                <ListItem label="Trimite-o mandatarului până la termen și păstrează o copie." />
              </List>
              <HStack gap={2} wrap="wrap" vAlign="center">
                <Button label="Printează procura" onClick={() => setIsPrinting(true)} />
              </HStack>
              <Text type="label" color="secondary">
                Ce nu face Quorum: nu este furnizor de servicii de încredere calificat, nu primește
                documentul semnat, nu îl trimite mandatarului și nu marchează procura ca depusă.
                Nivelul semnăturii electronice îl stabilește și îl confirmă exclusiv furnizorul ales.
              </Text>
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
