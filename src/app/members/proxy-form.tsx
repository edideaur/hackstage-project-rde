import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Selector} from '@astryxdesign/core/Selector';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useEffect, useState} from 'react';
import {memberPaths} from './navigation';
import {useMemberSession} from './session';

type ProxyRules = {
  maxMembersPerHolder?: number | null;
  hasMemberCap?: boolean;
  holderEligibility?: string;
  form?: string;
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

const choiceLabels: Record<string, string> = {
  for: 'Pentru',
  against: 'Împotrivă',
  abstain: 'Abținere',
};

function formatDate(value: string | null) {
  if (!value) return 'Neconfirmat';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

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
  const hasNoMemberCap = proxyRules.hasMemberCap === false;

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
      if (!response.ok) throw new Error(data.message ?? 'Formularul nu a putut fi pregătit.');
      setPrepared(data.proxy);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Formularul nu a putut fi pregătit.');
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

            <HStack gap={2} wrap="wrap" vAlign="center">
              <Button
                label={isSaving ? 'Se pregătește…' : prepared ? 'Actualizează formularul' : 'Pregătește formularul'}
                variant="primary"
                isDisabled={isSaving || holderName.trim().length < 2}
                onClick={() => void save()}
              />
            </HStack>

            <Text type="label" color="secondary">
              Pașii tăi: pregătește formularul, semnează-l în forma cerută de societate și depune-l sau trimite-l până la termen.
              Quorum nu primește procura semnată și nu o trimite societății.
            </Text>
          </>
        )}
      </VStack>
    </Card>
  );
}
