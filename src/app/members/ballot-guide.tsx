import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Divider} from '@astryxdesign/core/Divider';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useState} from 'react';
import {createPortal} from 'react-dom';

export type BallotChoice = 'for' | 'against' | 'abstain';

export type BallotAgendaItem = {order: number; title: string; choice: BallotChoice | null};

const choiceLabels: Record<BallotChoice, string> = {
  for: 'Pentru',
  against: 'Împotrivă',
  abstain: 'Abținere',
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
    window.print();
  }

  return (
    <>
      <style>{printCss}</style>

      <Card padding={6}>
        <VStack gap={4} hAlign="start" width="100%" maxWidth={620}>
          <Heading level={2}>Ghid personal pentru adunare</Heading>
          <Text as="p" color="secondary">
            O pagină A4 cu punctele de pe agendă, alegerea ta și loc pentru notițe, ca să o ai la
            îndemână dacă participi în persoană. Nu conține datele contului tău.
          </Text>
          <TextInput
            label="Nume pe ghid (opțional)"
            description="Apare doar pe pagina tipărită și nu este salvat."
            value={name}
            onChange={setName}
            autoComplete="off"
            controlStyle={{minHeight: 'var(--spacing-11)'}}
          />
          <HStack gap={2} wrap="wrap">
            <Button label="Printează ghidul" variant="primary" onClick={printGuide} />
          </HStack>

          <Divider />

          <VStack gap={2} hAlign="start" width="100%">
            <Heading level={3}>Semnare electronică</Heading>
            <Text as="p" color="secondary">
              Ghidul acesta este o pagină personală de lucru, nu un buletin oficial al societății,
              așa că nu se semnează electronic și nu se trimite. Când societatea îți cere semnarea
              electronică a unui document, folosește acțiunea „Semnează electronic” din secțiunea
              de procură, dacă un furnizor este configurat.
            </Text>
            <Button
              label="Semnează electronic"
              isDisabled
              tooltip="Ghidul nu este un document oficial. Semnarea electronică se face din secțiunea de procură."
            />
            <Text type="label" color="secondary">
              Varianta tipărită rămâne mereu disponibilă: printează ghidul, scrie cu pixul ce
              trebuie și păstrează o copie. Quorum nu îl trimite societății în locul tău.
            </Text>
            <Text type="label" color="secondary">
              Quorum nu este un furnizor de servicii de încredere calificat și nu păstrează
              documente semnate. Nivelul semnăturii îl stabilește și îl confirmă furnizorul ales,
              nu Quorum.
            </Text>
          </VStack>
        </VStack>
      </Card>

      {createPortal(
        <VStack data-ballot-guide="" gap={3} hAlign="start" width="100%" aria-hidden="true">
        <Heading level={1}>Ghidul meu · {society}</Heading>
        <Text as="p"><strong>{title}</strong></Text>
        <Text as="p">
          Data: {date} · Locul: {place}{isSample ? ' (agendă demonstrativă)' : ''}
        </Text>
        {name.trim() && <Text as="p">Nume: {name.trim()}</Text>}
        {!hasIntentions && (
          <Text as="p">
            Nu ai notat încă nicio intenție. Bifează alegerea ta cu pixul, după ce citești fiecare punct.
          </Text>
        )}

        {agenda.map(item => (
          <VStack key={item.order} data-guide-item="" gap={1} hAlign="start" width="100%">
            <Heading level={2}>{item.order}. {item.title}</Heading>
            <Text as="p">
              {item.choice
                ? `Alegerea mea: ${choiceLabels[item.choice]}`
                : '☐ Pentru    ☐ Împotrivă    ☐ Abținere'}
            </Text>
            <VStack data-guide-notes="" gap={1} hAlign="start" width="100%">
              <Text type="label">Notițe</Text>
              <Divider />
              <Divider />
            </VStack>
          </VStack>
        ))}

        <Text as="p" data-guide-disclaimer="">
          Acest ghid nu este un buletin de vot oficial și nu are valoare juridică. Votul se
          exprimă doar prin procedura societății. Intențiile tale rămân private.
        </Text>
        </VStack>,
        document.body,
      )}
    </>
  );
}
