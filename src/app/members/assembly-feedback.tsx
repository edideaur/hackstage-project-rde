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

const blockerOptions = [
  {value: 'niciunul', label: 'Nimic nu m-a blocat'},
  {value: 'timp', label: 'Lipsă de timp'},
  {value: 'agenda', label: 'Agenda sau rezumatele'},
  {value: 'autentificare', label: 'Intrarea în cont'},
  {value: 'procura', label: 'Procura sau ghidul'},
  {value: 'notificari', label: 'Notificările'},
  {value: 'altceva', label: 'Altceva'},
];

// Post-assembly feedback (EDI-65). One response per member and assembly; a
// second submit updates it. The public report never reads this table.
export function AssemblyFeedback({assemblyId, initial}: {assemblyId: string; initial: MyFeedback | null}) {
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
      setError('Alege o notă de la 1 la 5.');
      return;
    }
    setIsSaving(true);
    setError('');
    try {
      const response = await fetch('/api/member/assembly-feedback', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          assemblyId,
          rating,
          helped,
          blocker,
          blocked,
          comment,
          shareName,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message ?? 'Răspunsul nu a putut fi trimis.');
      setHasSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Răspunsul nu a putut fi trimis.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Card padding={6}>
      <VStack gap={4} hAlign="start" width="100%" maxWidth={620}>
        <VStack gap={1} hAlign="start">
          <Text size="lg" weight="semibold">Cum a fost?</Text>
          <Text as="p" color="secondary">
            Trei întrebări scurte despre adunarea care tocmai s-a încheiat. Răspunsul este privat:
            apare doar în sinteza echipei, fără numele tău dacă nu alegi altfel.
          </Text>
        </VStack>

        {hasSaved && (
          <Banner
            status="success"
            title="Mulțumim. Răspunsul tău este salvat."
            description="Poți modifica oricând răspunsul de mai jos; se păstrează o singură versiune."
          />
        )}
        {error && <Banner status="error" title={error} role="alert" />}

        {!isSignedIn ? (
          <HStack gap={2} wrap="wrap" vAlign="center">
            <Text color="secondary">Intră în cont ca să trimiți un răspuns.</Text>
            <Button label="Intră în cont" size="sm" href={memberPaths.join} />
          </HStack>
        ) : (
          <>
            <VStack gap={1} hAlign="start">
              <RadioList
                label="1. Cât de utilă a fost adunarea?"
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
              <Text type="label" color="secondary">1 = deloc utilă · 5 = foarte utilă</Text>
            </VStack>

            <TextArea
              label="2. Ce te-a ajutat?"
              description="Un rezumat, un citat, procura sau altceva. Poți lăsa gol."
              value={helped}
              onChange={setHelped}
              rows={3}
              maxLength={1000}
              isOptional
            />

            <VStack gap={2} hAlign="start" width="100%">
              <Selector
                label="3. Ce te-a blocat?"
                options={blockerOptions}
                value={blocker}
                onChange={value => setBlocker(value ?? 'niciunul')}
              />
              <TextArea
                label="Detalii despre blocaj"
                description="Opțional. Fără date personale ale altor persoane."
                value={blocked}
                onChange={setBlocked}
                rows={2}
                maxLength={1000}
                isOptional
              />
            </VStack>

            <TextArea
              label="Orice altceva?"
              description="Opțional. Ne ajută să prioritizăm următoarea versiune."
              value={comment}
              onChange={setComment}
              rows={3}
              maxLength={2000}
              isOptional
            />

            <CheckboxInput
              label="Poate apărea numele meu lângă comentariu"
              description="Implicit răspunsul apare ca „Anonim”. Numele nu este niciodată public în raport."
              value={shareName}
              onChange={setShareName}
            />

            <HStack gap={2} wrap="wrap" vAlign="center">
              <Button
                label={hasSaved ? 'Salvează modificările' : 'Trimite răspunsul'}
                variant="primary"
                isDisabled={isSaving}
                onClick={() => void submit()}
              />
              <Text type="label" color="secondary">
                Un singur răspuns pe adunare; îl poți edita oricând.
              </Text>
            </HStack>
          </>
        )}
      </VStack>
    </Card>
  );
}
