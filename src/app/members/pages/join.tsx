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
import {useCopy} from '../../i18n/provider';
import {openDemoPersona} from '../../royalty/data';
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
  const copy = useCopy();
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
  const [demo, setDemo] = useState<{enabled: boolean; hasPersonas?: boolean; member: {name: string; societies: string[]}} | null>(null);
  const confirmWord = copy.t('join.confirmWord');

  useEffect(() => {
    let active = true;
    fetch('/api/demo/accounts', {credentials: 'same-origin', cache: 'no-store'})
      .then(response => (response.ok ? response.json() : null))
      .then(data => {
        if (active && data?.enabled) setDemo(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function demoLogin() {
    if (!demo || isBusy) return;
    setError('');
    setIsBusy(true);
    try {
      if (demo.hasPersonas) {
        await openDemoPersona('member', copy.language);
        return;
      }
      await startSession({
        name: demo.member.name,
        consent: true,
        societies: demo.member.societies,
        memberNumbers: {},
      });
      void navigate(memberPaths.home, {replace: true});
    } catch (cause) {
      setError(copy.errorText(cause));
    } finally {
      setIsBusy(false);
    }
  }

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
        if (active) setError(copy.t('join.errorLoadSocieties'));
      });
    return () => {
      active = false;
    };
  }, [copy]);

  async function submit() {
    setError('');
    if (name.trim().length < 2) {
      setError(copy.t('join.errorName'));
      return;
    }
    if (!consent) {
      setError(copy.t('join.errorConsent'));
      return;
    }
    setIsBusy(true);
    try {
      await startSession({name, consent, societies: selected, memberNumbers: numbers});
      void navigate(memberPaths.home, {replace: true});
    } catch (cause) {
      setError(copy.errorText(cause));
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
    if (confirmation.trim().toUpperCase() !== confirmWord) return;
    setDeleteError('');
    setIsDeleting(true);
    try {
      const deleted = await deleteAccount(confirmation.trim());
      setIsDeleteOpen(false);
      void navigate(memberPaths.home, {replace: true, state: {accountDeleted: deleted}});
    } catch (cause) {
      setDeleteError(copy.errorText(cause));
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <MemberPage
      eyebrow={copy.t(isSignedIn ? 'join.eyebrowMember' : 'join.eyebrowGuest')}
      title={isSignedIn && member?.name
        ? copy.t('join.titleMember', {name: member.name})
        : copy.t('join.titleGuest')}
      description={copy.t(isSignedIn ? 'join.descriptionMember' : 'join.descriptionGuest')}>
      <Banner status="info" title={copy.t('join.bannerTitle')} description={copy.t('join.bannerBody')} />

      {error && <Banner status="error" title={error} role="alert" />}

      <Card padding={6}>
        <VStack gap={5} hAlign="start" width="100%" maxWidth={620}>
          <TextInput
            label={copy.t('join.nameLabel')}
            value={name}
            onChange={setName}
            placeholder={copy.t('join.namePlaceholder')}
            autoComplete="name"
            isRequired
            controlStyle={{minHeight: 'var(--spacing-11)'}}
          />

          {societies.length === 0 ? (
            <Text color="secondary" role="status">{copy.t('join.loadingSocieties')}</Text>
          ) : (
            <>
              <CheckboxList
                label={copy.t('join.societiesLabel')}
                description={copy.t('join.societiesDescription')}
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
                  label={copy.t('join.memberNumber', {society: society.name})}
                  value={numbers[society.id] ?? ''}
                  onChange={value => setNumbers({...numbers, [society.id]: value})}
                  placeholder={copy.t('join.optional')}
                  isOptional
                  controlStyle={{minHeight: 'var(--spacing-11)'}}
                />
              ))}
            </>
          )}

          {isSignedIn ? (
            <HStack gap={2} wrap="wrap">
              <Button
                label={copy.t(isBusy ? 'join.saving' : 'join.save')}
                variant="primary"
                isDisabled={isBusy}
                onClick={() => void submit()}
              />
              <Button label={copy.t('join.backHome')} href={memberPaths.home} />
              <Button label={copy.t('join.signOut')} onClick={() => void signOut()} />
            </HStack>
          ) : (
            <>
              {demo?.enabled && (
                <Button
                  label={copy.t('join.demoLogin')}
                  size="lg"
                  onClick={() => void demoLogin()}
                  isDisabled={isBusy}
                />
              )}
              <CheckboxInput
                label={copy.t('join.consentLabel')}
                description={copy.t('join.consentDescription')}
                value={consent}
                onChange={setConsent}
              />
              <HStack gap={2} wrap="wrap">
                <Button
                  label={copy.t(isBusy ? 'join.creating' : 'join.create')}
                  variant="primary"
                  isDisabled={isBusy}
                  onClick={() => void submit()}
                />
                <Button label={copy.t('join.readPrivacy')} href={privacyPath} />
              </HStack>
            </>
          )}
        </VStack>
      </Card>

      {isSignedIn && memberships.length > 0 && (
        <Card padding={6}>
          <VStack gap={5} hAlign="start" width="100%" maxWidth={620}>
            <VStack gap={1} hAlign="start">
              <Text weight="semibold">{copy.t('join.verifyTitle')}</Text>
              <Text color="secondary">{copy.t('join.verifyBody')}</Text>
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
            <Text size="lg" weight="semibold">{copy.t('join.myData')}</Text>
            <Text as="p" color="secondary">
              {copy.t('join.consentLine', {
                date: copy.date(member?.consentAt ?? null, 'join.consentDateUnrecorded'),
                version: member?.consentVersion
                  ? copy.t('join.consentVersion', {version: member.consentVersion})
                  : '',
              })}
            </Text>
            <HStack gap={2} wrap="wrap">
              <Button label={copy.t('join.download')} href="/api/member/export" />
              <Button label={copy.t('join.readPrivacy')} href={privacyPath} />
            </HStack>
            <VStack gap={2} hAlign="start">
              <Text weight="semibold">{copy.t('join.deleteTitle')}</Text>
              <Text as="p" color="secondary">{copy.t('join.deleteBody')}</Text>
              <Button
                label={copy.t('join.delete')}
                variant="destructive"
                onClick={() => setIsDeleteOpen(true)}
              />
            </VStack>
          </VStack>
        </Card>
      )}
      <Text color="secondary" type="label">{copy.t('join.privacyLine')}</Text>

      {isSignedIn && (
        <Dialog
          isOpen={isDeleteOpen}
          onOpenChange={closeDeleteDialog}
          purpose="form"
          width={480}>
          <Layout
            header={
              <DialogHeader
                title={copy.t('join.dialogTitle')}
                subtitle={copy.t('join.dialogSubtitle')}
                onOpenChange={closeDeleteDialog}
              />
            }
            content={
              <LayoutContent>
                <VStack gap={4} hAlign="start">
                  <Text as="p">{copy.t('join.dialogBody')}</Text>
                  <Text as="p" color="secondary">{copy.t('join.dialogBodySecondary')}</Text>
                  <TextInput
                    label={copy.t('join.confirmLabel', {word: confirmWord})}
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
                    label={copy.t('join.cancel')}
                    isDisabled={isDeleting}
                    onClick={() => closeDeleteDialog(false)}
                  />
                  <Button
                    label={copy.t(isDeleting ? 'join.deleting' : 'join.deleteFinal')}
                    variant="destructive"
                    isLoading={isDeleting}
                    isDisabled={isDeleting || confirmation.trim().toUpperCase() !== confirmWord}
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
