import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {RadioList, RadioListItem} from '@astryxdesign/core/RadioList';
import {Selector} from '@astryxdesign/core/Selector';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {useState} from 'react';
import {ApiError} from '../i18n/api-error';
import type {MessageKey} from '../i18n/messages/ro';
import {useCopy} from '../i18n/provider';
import {memberPaths} from './navigation';
import {useMemberSession} from './session';

export type MyFeedback = {
  rating: number;
  helped: string | null;
  blocker: string;
  blocked: string | null;
  comment: string | null;
  shareName: boolean;
  submittedAt: string | null;
};

const blockerKeys: Record<string, MessageKey> = {
  niciunul: 'feedback.blockerNone',
  timp: 'feedback.blockerTime',
  agenda: 'feedback.blockerAgenda',
  autentificare: 'feedback.blockerLogin',
  procura: 'feedback.blockerProxy',
  notificari: 'feedback.blockerNotifications',
  altceva: 'feedback.blockerOther',
};

// Post-assembly feedback (EDI-65). One response per member and assembly; a
// second submit updates it. The public report never reads this table.
export function AssemblyFeedback({assemblyId, initial}: {assemblyId: string; initial: MyFeedback | null}) {
  const copy = useCopy();
  const {isSignedIn} = useMemberSession();
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [helped, setHelped] = useState(initial?.helped ?? '');
  const [blocker, setBlocker] = useState(initial?.blocker ?? 'niciunul');
  const [blocked, setBlocked] = useState(initial?.blocked ?? '');
  const [comment, setComment] = useState(initial?.comment ?? '');
  const [shareName, setShareName] = useState(initial?.shareName ?? false);
  const [hasSaved, setHasSaved] = useState(initial !== null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (rating < 1) {
      setError(copy.t('feedback.ratingError'));
      return;
    }
    setIsSaving(true);
    setError('');
    try {
      const response = await fetch('/api/member/assembly-feedback', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({assemblyId, rating, helped, blocker, blocked, comment, shareName}),
      });
      const data = await response.json();
      if (!response.ok) throw new ApiError(data.message, response.status, data.code);
      setHasSaved(true);
    } catch (cause) {
      setError(copy.errorText(cause));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Card padding={6}>
      <VStack gap={4} hAlign="start" width="100%" maxWidth={620}>
        <VStack gap={1} hAlign="start">
          <Text size="lg" weight="semibold">{copy.t('feedback.title')}</Text>
          <Text as="p" color="secondary">{copy.t('feedback.intro')}</Text>
        </VStack>

        {hasSaved && (
          <Banner status="success" title={copy.t('feedback.savedTitle')} description={copy.t('feedback.savedBody')} />
        )}
        {error && <Banner status="error" title={error} role="alert" />}

        {!isSignedIn ? (
          <HStack gap={2} wrap="wrap" vAlign="center">
            <Text color="secondary">{copy.t('feedback.signIn')}</Text>
            <Button label={copy.t('common.signIn')} size="sm" href={memberPaths.join} />
          </HStack>
        ) : (
          <>
            <VStack gap={1} hAlign="start">
              <RadioList
                label={copy.t('feedback.ratingLabel')}
                value={rating ? String(rating) : ''}
                onChange={value => {
                  const next = Number(value);
                  if (next >= 1 && next <= 5) setRating(next);
                }}
                orientation="horizontal"
                isRequired>
                <RadioListItem value="1" label="1" />
                <RadioListItem value="2" label="2" />
                <RadioListItem value="3" label="3" />
                <RadioListItem value="4" label="4" />
                <RadioListItem value="5" label="5" />
              </RadioList>
              <Text type="label" color="secondary">{copy.t('feedback.ratingHint')}</Text>
            </VStack>

            <TextArea
              label={copy.t('feedback.helpedLabel')}
              description={copy.t('feedback.helpedDescription')}
              value={helped}
              onChange={setHelped}
              rows={3}
              maxLength={1000}
              isOptional
            />

            <VStack gap={2} hAlign="start" width="100%">
              <Selector
                label={copy.t('feedback.blockerLabel')}
                options={Object.entries(blockerKeys).map(([value, key]) => ({value, label: copy.t(key)}))}
                value={blocker}
                onChange={value => setBlocker(value ?? 'niciunul')}
              />
              <TextArea
                label={copy.t('feedback.blockedLabel')}
                description={copy.t('feedback.blockedDescription')}
                value={blocked}
                onChange={setBlocked}
                rows={2}
                maxLength={1000}
                isOptional
              />
            </VStack>

            <TextArea
              label={copy.t('feedback.commentLabel')}
              description={copy.t('feedback.commentDescription')}
              value={comment}
              onChange={setComment}
              rows={3}
              maxLength={2000}
              isOptional
            />

            <CheckboxInput
              label={copy.t('feedback.shareNameLabel')}
              description={copy.t('feedback.shareNameDescription')}
              value={shareName}
              onChange={setShareName}
            />

            <HStack gap={2} wrap="wrap" vAlign="center">
              <Button
                label={copy.t(hasSaved ? 'feedback.save' : 'feedback.submit')}
                variant="primary"
                isDisabled={isSaving}
                onClick={() => void submit()}
              />
              <Text type="label" color="secondary">{copy.t('feedback.savedNote')}</Text>
            </HStack>
          </>
        )}
      </VStack>
    </Card>
  );
}
