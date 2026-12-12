import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {CheckboxList, CheckboxListItem} from '@astryxdesign/core/CheckboxList';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useEffect, useState} from 'react';
import {useNavigate} from 'react-router';
import {privacyPath} from '../../quorum/navigation';
import {MembershipStatus} from '../membership-proof';
import {memberPaths} from '../navigation';
import {useMemberSession} from '../session';
import {MemberPage} from '../ui';

type SocietyOption = {
  id: string;
  name: string;
  collects: string;
};

export default function JoinPage() {
  const navigate = useNavigate();
  const {member, memberships, isSignedIn, startSession, signOut} = useMemberSession();
  const [name, setName] = useState(member?.name ?? '');
  const [consent, setConsent] = useState(isSignedIn);
  const [societies, setSocieties] = useState<SocietyOption[]>([]);
  const [selected, setSelected] = useState<string[]>(memberships.map(item => item.societyId));
  const [numbers, setNumbers] = useState<Record<string, string>>(
    Object.fromEntries(memberships.map(item => [item.societyId, item.memberNumber ?? ''])),
  );
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (!member) return;
    setName(member.name ?? '');
    setConsent(true);
    setSelected(memberships.map(item => item.societyId));
    setNumbers(Object.fromEntries(memberships.map(item => [item.societyId, item.memberNumber ?? ''])));
    // Fill once when the session arrives; later edits stay untouched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.id]);

  useEffect(() => {
    let active = true;
    fetch('/api/societies', {credentials: 'same-origin'})
      .then(response => response.json())
      .then((data: {societies?: SocietyOption[]}) => {
        if (active) setSocieties(data.societies ?? []);
      })
      .catch(() => {
        if (active) setError('Nu am putut încărca societățile.');
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit() {
    setError('');
    if (name.trim().length < 2) {
      setError('Spune-ne cum vrei să apari în cont.');
      return;
    }
    if (!consent) {
      setError('Bifează acordul pentru a continua.');
      return;
    }
    setIsBusy(true);
    try {
      await startSession({name, consent, societies: selected, memberNumbers: numbers});
      void navigate(memberPaths.home, {replace: true});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Nu am putut salva contul.');
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <MemberPage
      eyebrow={isSignedIn ? 'Contul tău' : 'Intră în spațiul artiștilor'}
      title={isSignedIn && member?.name ? `Salut, ${member.name}.` : 'Un cont. Doar ale tale.'}
      description={
        isSignedIn
          ? 'Aici poți schimba numele și societățile din care faci parte, sau te poți deconecta.'
          : 'Alegi un nume și societățile din care faci parte. Fără SMS, fără parolă, fără date trimise societății.'
      }>
      <Banner
        status="info"
        title="Cont local de prototip"
        description="La hackathon, contul trăiește într-o sesiune privată pe acest server. Autentificarea reală vine în beta; aici nu cerem cod prin SMS. Apartenența o poți verifica încărcând o dovadă."
      />

      {error && <Banner status="error" title={error} />}

      <Card padding={6}>
        <VStack gap={5} hAlign="start" width="100%" maxWidth={620}>
          <TextInput
            label="Numele tău"
            value={name}
            onChange={setName}
            placeholder="Cum vrei să apari în cont"
            autoComplete="name"
            isRequired
          />

          {societies.length === 0 ? (
            <Text color="secondary">Se încarcă societățile…</Text>
          ) : (
            <>
              <CheckboxList
                label="Societățile din care faci parte"
                description="Poți alege mai multe sau sări peste acest pas."
                value={selected}
                onChange={setSelected}
                hasDividers>
                {societies.map(society => (
                  <CheckboxListItem
                    key={society.id}
                    value={society.id}
                    label={<Text weight="medium">{society.name}</Text>}
                    description={<Text type="supporting" color="secondary">{society.collects}</Text>}
                  />
                ))}
              </CheckboxList>
              {societies.filter(society => selected.includes(society.id)).map(society => (
                <TextInput
                  key={society.id}
                  label={`${society.name} · număr de membru`}
                  value={numbers[society.id] ?? ''}
                  onChange={value => setNumbers({...numbers, [society.id]: value})}
                  placeholder="Opțional"
                  isOptional
                />
              ))}
            </>
          )}

          {isSignedIn ? (
            <HStack gap={2} wrap="wrap">
              <Button
                label={isBusy ? 'Se salvează…' : 'Salvează modificările'}
                variant="primary"
                isDisabled={isBusy}
                onClick={() => void submit()}
              />
              <Button label="Înapoi acasă" href={memberPaths.home} />
              <Button label="Deconectare" onClick={() => void signOut()} />
            </HStack>
          ) : (
            <>
              <CheckboxInput
                label="Accept nota de confidențialitate și stocarea datelor contului."
                description="Poți șterge contul oricând. Intențiile de vot nu sunt publice."
                value={consent}
                onChange={setConsent}
              />
              <HStack gap={2} wrap="wrap">
                <Button
                  label={isBusy ? 'Se creează contul…' : 'Intră în cont'}
                  variant="primary"
                  isDisabled={isBusy}
                  onClick={() => void submit()}
                />
                <Button label="Citește nota de confidențialitate" href={privacyPath} />
              </HStack>
            </>
          )}
        </VStack>
      </Card>

      {isSignedIn && memberships.length > 0 && (
        <Card padding={6}>
          <VStack gap={5} hAlign="start" width="100%" maxWidth={620}>
            <VStack gap={1} hAlign="start">
              <Text weight="semibold">Verifică-ți apartenența</Text>
              <Text color="secondary">
                Până nu o verificăm, apartenența rămâne doar declarată. Încarcă o dovadă pentru fiecare societate.
              </Text>
            </VStack>
            {memberships.map(item => (
              <VStack key={item.societyId} gap={2} hAlign="start" width="100%">
                <Text weight="medium">{item.societyName}</Text>
                <MembershipStatus societyId={item.societyId} societyName={item.societyName} />
              </VStack>
            ))}
          </VStack>
        </Card>
      )}

      <Text color="secondary" type="label">
        Numele și societățile sunt vizibile doar pentru tine. Susținerile pot apărea public doar ca număr,
        iar numele tău doar dacă alegi explicit.
      </Text>
    </MemberPage>
  );
}
