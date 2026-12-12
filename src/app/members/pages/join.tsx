import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {CheckboxList, CheckboxListItem} from '@astryxdesign/core/CheckboxList';
import {Dialog, DialogHeader} from '@astryxdesign/core/Dialog';
import {HStack, Layout, LayoutContent, LayoutFooter, VStack} from '@astryxdesign/core/Layout';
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

function formatDate(value: string | null) {
  if (!value) return 'neînregistrat';
  return new Intl.DateTimeFormat('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
}

export default function JoinPage() {
  const navigate = useNavigate();
  const {member, memberships, isSignedIn, startSession, signOut, deleteAccount} = useMemberSession();
  const [name, setName] = useState(member?.name ?? '');
  const [consent, setConsent] = useState(isSignedIn);
  const [societies, setSocieties] = useState<SocietyOption[]>([]);
  const [selected, setSelected] = useState<string[]>(memberships.map(item => item.societyId));
  const [numbers, setNumbers] = useState<Record<string, string>>(
    Object.fromEntries(memberships.map(item => [item.societyId, item.memberNumber ?? ''])),
  );
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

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

  function closeDeleteDialog(open: boolean) {
    setIsDeleteOpen(open);
    if (!open) {
      setConfirmation('');
      setDeleteError('');
    }
  }

  async function handleDelete() {
    if (confirmation.trim().toUpperCase() !== 'ȘTERGE') return;
    setDeleteError('');
    setIsDeleting(true);
    try {
      const deleted = await deleteAccount(confirmation.trim());
      setIsDeleteOpen(false);
      void navigate(memberPaths.home, {replace: true, state: {accountDeleted: deleted}});
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : 'Nu am putut șterge contul.');
    } finally {
      setIsDeleting(false);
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

      {error && <Banner status="error" title={error} role="alert" />}

      <Card padding={6}>
        <VStack gap={5} hAlign="start" width="100%" maxWidth={620}>
          <TextInput
            label="Numele tău"
            value={name}
            onChange={setName}
            placeholder="Cum vrei să apari în cont"
            autoComplete="name"
            isRequired
            controlStyle={{minHeight: 'var(--spacing-11)'}}
          />

          {societies.length === 0 ? (
            <Text color="secondary" role="status">Se încarcă societățile…</Text>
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
                  controlStyle={{minHeight: 'var(--spacing-11)'}}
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
                label="Sunt de acord ca Quorum să stocheze numele, apartenențele, intențiile de vot și susținerile mele."
                description="Bifa este goală până o alegi tu. Poți retrage acordul oricând ștergându-ți contul."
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

      {isSignedIn && (
        <Card padding={6}>
          <VStack gap={4} hAlign="start" width="100%" maxWidth={620}>
            <Text size="lg" weight="semibold">Datele tale</Text>
            <Text as="p" color="secondary">
              Acord pentru stocarea intențiilor și susținerilor: {formatDate(member?.consentAt ?? null)}
              {member?.consentVersion ? ` · versiunea ${member.consentVersion}` : ''}.
            </Text>
            <HStack gap={2} wrap="wrap">
              <Button label="Descarcă datele mele" href="/api/member/export" />
              <Button label="Citește nota de confidențialitate" href={privacyPath} />
            </HStack>
            <VStack gap={2} hAlign="start">
              <Text weight="semibold">Șterge contul</Text>
              <Text as="p" color="secondary">
                Șterge definitiv numele, apartenențele, intențiile de vot, susținerile,
                formularele de procură pregătite și sesiunile. Rămân doar numere anonime,
                fără numele tău.
              </Text>
              <Button
                label="Șterge contul"
                variant="destructive"
                onClick={() => setIsDeleteOpen(true)}
              />
            </VStack>
          </VStack>
        </Card>
      )}
      <Text color="secondary" type="label">
        Numele și societățile sunt vizibile doar pentru tine. Susținerile pot apărea public doar ca număr,
        iar numele tău doar dacă alegi explicit.
      </Text>

      {isSignedIn && (
        <Dialog
          isOpen={isDeleteOpen}
          onOpenChange={closeDeleteDialog}
          purpose="form"
          width={480}>
          <Layout
            header={
              <DialogHeader
                title="Șterge contul definitiv?"
                subtitle="Această acțiune nu poate fi anulată."
                onOpenChange={closeDeleteDialog}
              />
            }
            content={
              <LayoutContent>
                <VStack gap={4} hAlign="start">
                  <Text as="p">
                    Se șterg numele, apartenențele, intențiile de vot, susținerile,
                    formularele de procură pregătite și toate sesiunile deschise.
                  </Text>
                  <Text as="p" color="secondary">
                    Contoarele anonime rămân, dar nu mai pot fi legate de tine.
                    Nu păstrăm numele, telefonul sau conținutul acțiunilor tale.
                  </Text>
                  <TextInput
                    label="Scrie ȘTERGE pentru a confirma"
                    value={confirmation}
                    onChange={setConfirmation}
                  />
                  {deleteError && <Banner status="error" title={deleteError} />}
                </VStack>
              </LayoutContent>
            }
            footer={
              <LayoutFooter hasDivider>
                <HStack gap={2} hAlign="end" width="100%">
                  <Button
                    label="Anulează"
                    isDisabled={isDeleting}
                    onClick={() => closeDeleteDialog(false)}
                  />
                  <Button
                    label={isDeleting ? 'Se șterge…' : 'Șterge definitiv'}
                    variant="destructive"
                    isLoading={isDeleting}
                    isDisabled={isDeleting || confirmation.trim().toUpperCase() !== 'ȘTERGE'}
                    onClick={() => void handleDelete()}
                  />
                </HStack>
              </LayoutFooter>
            }
          />
        </Dialog>
      )}
    </MemberPage>
  );
}
