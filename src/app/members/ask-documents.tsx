import {Badge} from '@astryxdesign/core/Badge';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {TextArea} from '@astryxdesign/core/TextArea';
import {useState} from 'react';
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
      if (!response.ok) throw new Error(data.message ?? 'Întrebarea nu a putut fi trimisă.');
      setAnswer(data as Answer);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Întrebarea nu a putut fi trimisă.');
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
            <Text size="lg" weight="semibold">Întreabă documentele</Text>
            <Text color="secondary">Răspunsul folosește doar documentele publice încărcate și citează pagina.</Text>
          </VStack>
        </HStack>

        {isSignedIn ? (
          <>
            <TextArea
              label="Ce vrei să înțelegi?"
              value={question}
              onChange={setQuestion}
              placeholder="De exemplu: ce trebuie să raporteze un producător despre YouTube?"
              maxLength={500}
              rows={3}
              description="Nu trimitem intențiile tale de vot sau datele contului către model."
            />
            <HStack gap={2} wrap="wrap" vAlign="center">
              <Button
                label={isAsking ? 'Se caută în documente…' : 'Întreabă'}
                variant="primary"
                isDisabled={isAsking || question.trim().length < 8}
                onClick={() => void ask()}
              />
              <Text type="label" color="secondary">Maxim 20 de întrebări pe oră.</Text>
            </HStack>
          </>
        ) : (
          <HStack gap={2} wrap="wrap" vAlign="center">
            <Text color="secondary">Intră în cont ca să poți pune o întrebare.</Text>
            <Button label="Intră în cont" size="sm" href={memberPaths.join} />
          </HStack>
        )}

        {error && <Banner status="error" title={error} role="alert" />}

        {answer && (
          answer.answered ? (
            <VStack gap={3} hAlign="start" width="100%">
              {answer.cached && <Badge label="Pre-generat pentru demo" variant="neutral" />}
              <Banner status="success" title="Răspuns din documente" description={answer.answer} role="status" />
              {answer.citations.map(citation => (
                <Card key={`${citation.page}-${citation.quote}`} padding={4} variant="muted">
                  <VStack gap={2} hAlign="start">
                    <Text type="label" color="secondary">
                      {citation.documentTitle} · pagina {citation.page}
                    </Text>
                    <Text as="p">„{citation.quote}”</Text>
                    <Button
                      label={`Vezi pagina ${citation.page}`}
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
              <Banner status="info" title="Documentele nu răspund" description={answer.answer} role="status" />
              {answer.suggestions.length > 0 && (
                <VStack gap={1} hAlign="start">
                  <Text type="label" color="secondary">Poți întreba despre</Text>
                  {answer.suggestions.map(suggestion => (
                    <Text key={suggestion} color="secondary">· {suggestion}</Text>
                  ))}
                </VStack>
              )}
            </VStack>
          )
        )}

        <Text type="label" color="secondary">
          Răspunsurile sunt extrase din documente, nu sunt sfaturi de vot. Verifică întotdeauna sursa.
        </Text>
        <Button label="Cum folosim întrebările" size="sm" href={memberPaths.privacy} />
      </VStack>
    </Card>
  );
}
