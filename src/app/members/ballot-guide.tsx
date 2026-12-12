import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Divider} from '@astryxdesign/core/Divider';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useState} from 'react';
import {createPortal} from 'react-dom';
import type {MessageKey} from '../i18n/messages/ro';
import {useCopy} from '../i18n/provider';

export type BallotChoice = 'for' | 'against' | 'abstain';

export type BallotAgendaItem = {order: number; title: string; choice: BallotChoice | null};

const choiceKeys: Record<BallotChoice, MessageKey> = {
  for: 'assembly.choiceFor',
  against: 'assembly.choiceAgainst',
  abstain: 'assembly.choiceAbstain',
};

// Print-only sheet. The app is hidden on paper; only [data-ballot-guide] is laid out.
// Astryx has no print stylesheet surface, so the sheet keeps a small print-only
// rule set. Data attributes name the hooks because Astryx purity rules disallow
// raw className hooks on components.
const printCss = `
@media screen {
  [data-ballot-guide] { display: none; }
}
@media print {
  @page { size: A4; margin: 14mm; }
  html:not([data-print-sheet="proxy"]) body > *:not([data-ballot-guide]) { display: none !important; }
  html:not([data-print-sheet="proxy"]) [data-ballot-guide] {
    display: flex !important; position: static; flex-direction: column; gap: 3mm;
    width: auto; background: #fff; color: #000;
    font-family: system-ui, sans-serif; font-size: 11pt; line-height: 1.35;
  }
  html:not([data-print-sheet="proxy"]) [data-ballot-guide] [data-guide-item],
  html:not([data-print-sheet="proxy"]) [data-ballot-guide] [data-guide-notes] { display: flex; flex-direction: column; gap: 1mm; }
  html:not([data-print-sheet="proxy"]) [data-ballot-guide] * { color: #000 !important; }
  html:not([data-print-sheet="proxy"]) [data-ballot-guide] h1 { font-size: 18pt; margin: 0 0 2mm; }
  html:not([data-print-sheet="proxy"]) [data-ballot-guide] h2 { font-size: 12pt; margin: 0; }
  html:not([data-print-sheet="proxy"]) [data-ballot-guide] p { margin: 0 0 2mm; }
  html:not([data-print-sheet="proxy"]) [data-ballot-guide] [data-guide-item] { break-inside: avoid; border-top: 1px solid #000; padding-top: 2mm; }
  html:not([data-print-sheet="proxy"]) [data-ballot-guide] [data-guide-notes] { min-height: 16mm; }
  html:not([data-print-sheet="proxy"]) [data-ballot-guide] [data-guide-disclaimer] { border: 1px solid #000; padding: 2mm; margin-top: 4mm; font-size: 9pt; }
}
`;

export function BallotGuide({
  title,
  society,
  date,
  place,
  isSample,
  agenda,
  onPrint,
}: {
  title: string;
  society: string;
  date: string;
  place: string;
  isSample: boolean;
  agenda: BallotAgendaItem[];
  onPrint?: () => void;
}) {
  const copy = useCopy();
  const [name, setName] = useState('');
  const hasIntentions = agenda.some(item => item.choice);

  function printGuide() {
    document.documentElement.setAttribute('data-print-sheet', 'ballot');
    const clear = () => {
      if (document.documentElement.getAttribute('data-print-sheet') === 'ballot') {
        document.documentElement.removeAttribute('data-print-sheet');
      }
    };
    window.addEventListener('afterprint', clear, {once: true});
    onPrint?.();
    window.print();
  }

  return (
    <>
      <style>{printCss}</style>

      <Card padding={6}>
        <VStack gap={4} hAlign="start" width="100%" maxWidth={620}>
          <Heading level={2}>{copy.t('ballot.title')}</Heading>
          <Text as="p" color="secondary">{copy.t('ballot.description')}</Text>
          <TextInput
            label={copy.t('ballot.nameLabel')}
            description={copy.t('ballot.nameDescription')}
            value={name}
            onChange={setName}
            autoComplete="off"
            controlStyle={{minHeight: 'var(--spacing-11)'}}
          />
          <HStack gap={2} wrap="wrap">
            <Button label={copy.t('ballot.print')} variant="primary" onClick={printGuide} />
          </HStack>

          <Divider />

          <VStack gap={2} hAlign="start" width="100%">
            <Heading level={3}>{copy.t('ballot.esignTitle')}</Heading>
            <Text as="p" color="secondary">{copy.t('ballot.esignBody')}</Text>
            <Button
              label={copy.t('ballot.esignButton')}
              isDisabled
              tooltip={copy.t('ballot.esignTooltip')}
            />
            <Text type="label" color="secondary">{copy.t('ballot.printFallback')}</Text>
            <Text type="label" color="secondary">{copy.t('ballot.notQualified')}</Text>
          </VStack>
        </VStack>
      </Card>

      {createPortal(
        <VStack data-ballot-guide="" gap={3} hAlign="start" width="100%" aria-hidden="true">
        <Heading level={1}>{copy.t('ballot.sheetTitle', {society})}</Heading>
        <Text as="p"><strong>{title}</strong></Text>
        <Text as="p">
          {copy.t('ballot.datePlace', {
            date,
            place,
            sample: isSample ? copy.t('ballot.sampleSuffix') : '',
          })}
        </Text>
        {name.trim() && <Text as="p">{copy.t('ballot.nameOnSheet', {name: name.trim()})}</Text>}
        {!hasIntentions && <Text as="p">{copy.t('ballot.noIntentions')}</Text>}

        {agenda.map(item => (
          <VStack key={item.order} data-guide-item="" gap={1} hAlign="start" width="100%">
            <Heading level={2}>{item.order}. {item.title}</Heading>
            <Text as="p">
              {item.choice
                ? copy.t('ballot.myChoice', {choice: copy.t(choiceKeys[item.choice])})
                : copy.t('ballot.checkboxes')}
            </Text>
            <VStack data-guide-notes="" gap={1} hAlign="start" width="100%">
              <Text type="label">{copy.t('ballot.notes')}</Text>
              <Divider />
              <Divider />
            </VStack>
          </VStack>
        ))}

        <Text as="p" data-guide-disclaimer="">{copy.t('ballot.disclaimer')}</Text>
        </VStack>,
        document.body,
      )}
    </>
  );
}
