import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {useState} from 'react';
import {ApiError} from '../i18n/api-error';
import {useCopy} from '../i18n/provider';
import {memberPaths} from './navigation';
import {useMemberSession} from './session';

type Citation = {
  documentTitle: string;
  page: number;
  quote: string;
  sourceUrl: string;
};

type Answer = {
  answered: boolean;
  answer: string;
  citations: Citation[];
  suggestions: string[];
  cached?: boolean;
};

export function AskDocuments() {
  const copy = useCopy();
  const {isSignedIn} = useMemberSession();
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState('');
  const [isAsking, setIsAsking] = useState(false);

  async function ask() {
    setError('');
    setAnswer(null);
    setIsAsking(true);
    try {
      const response = await fetch('/api/ask', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({question}),
      });
      const data = await response.json();
      if (!response.ok) throw new ApiError(data.message, response.status, data.code);
      setAnswer(data as Answer);
    } catch (cause) {
      setError(copy.errorText(cause));
    } finally {
      setIsAsking(false);
    }
  }

  return (
    <Card padding={6}>
      <VStack gap={4} hAlign="start" width="100%">
        <HStack gap={2} vAlign="center">
          <Icon icon="info" size="lg" />
          <VStack gap={0.5} hAlign="start">
            <Text size="lg" weight="semibold">{copy.t('ask.title')}</Text>
            <Text color="secondary">{copy.t('ask.description')}</Text>
          </VStack>
        </HStack>

        {isSignedIn ? (
          <>
            <TextArea
              label={copy.t('ask.questionLabel')}
              value={question}
              onChange={setQuestion}
              placeholder={copy.t('ask.questionPlaceholder')}
              maxLength={500}
              rows={3}
              description={copy.t('ask.questionDescription')}
            />
            <HStack gap={2} wrap="wrap" vAlign="center">
              <Button
                label={copy.t(isAsking ? 'ask.asking' : 'ask.ask')}
                variant="primary"
                isDisabled={isAsking || question.trim().length < 8}
                onClick={() => void ask()}
              />
              <Text type="label" color="secondary">{copy.t('ask.limit')}</Text>
            </HStack>
          </>
        ) : (
          <HStack gap={2} wrap="wrap" vAlign="center">
            <Text color="secondary">{copy.t('ask.signIn')}</Text>
            <Button label={copy.t('common.signIn')} size="sm" href={memberPaths.join} />
          </HStack>
        )}

        {error && <Banner status="error" title={error} role="alert" />}

        {answer && (
          answer.answered ? (
            <VStack gap={3} hAlign="start" width="100%">
              {answer.cached && <Badge label={copy.t('ask.cached')} variant="neutral" />}
              <Banner status="success" title={copy.t('ask.answerTitle')} description={answer.answer} role="status" />
              {answer.citations.map(citation => (
                <Card key={`${citation.page}-${citation.quote}`} padding={4} variant="muted">
                  <VStack gap={2} hAlign="start">
                    <Text type="label" color="secondary">
                      {copy.t('ask.citationPage', {document: citation.documentTitle, page: citation.page})}
                    </Text>
                    <Text as="p">{copy.t('assembly.quote', {quote: citation.quote})}</Text>
                    <Button
                      label={copy.t('ask.viewPage', {page: citation.page})}
                      size="sm"
                      href={citation.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  </VStack>
                </Card>
              ))}
            </VStack>
          ) : (
            <VStack gap={2} hAlign="start" width="100%">
              <Banner status="info" title={copy.t('ask.noAnswerTitle')} description={answer.answer} role="status" />
              {answer.suggestions.length > 0 && (
                <VStack gap={1} hAlign="start">
                  <Text type="label" color="secondary">{copy.t('ask.suggestions')}</Text>
                  {answer.suggestions.map(suggestion => (
                    <Text key={suggestion} color="secondary">· {suggestion}</Text>
                  ))}
                </VStack>
              )}
            </VStack>
          )
        )}

        <Text type="label" color="secondary">{copy.t('ask.disclaimer')}</Text>
        <Button label={copy.t('ask.questionsPrivacy')} size="sm" href={memberPaths.privacy} />
      </VStack>
    </Card>
  );
}
