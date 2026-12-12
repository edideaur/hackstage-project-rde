import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useState} from 'react';

export type BallotChoice = 'for' | 'against' | 'abstain';

export type BallotAgendaItem = {order: number; title: string; choice: BallotChoice | null};

const choiceLabels: Record<BallotChoice, string> = {
  for: 'Pentru',
  against: 'Împotrivă',
  abstain: 'Abținere',
};

const GUIDE_ID = 'ballot-guide';

// Hides the whole app when printing and shows only the guide, as one A4 page.
const printCss = `
@media screen {
  #${GUIDE_ID} { display: none; }
}
@media print {
  @page { size: A4; margin: 14mm; }
  body * { visibility: hidden !important; }
  #${GUIDE_ID}, #${GUIDE_ID} * { visibility: visible !important; }
  #${GUIDE_ID} {
    position: absolute; top: 0; left: 0; width: 100%;
    background: #fff; color: #000;
    font-family: system-ui, sans-serif; font-size: 11pt; line-height: 1.35;
  }
  #${GUIDE_ID} h1 { font-size: 18pt; margin: 0 0 2mm; }
  #${GUIDE_ID} h2 { font-size: 11pt; margin: 0; }
  #${GUIDE_ID} p { margin: 0 0 2mm; }
  #${GUIDE_ID} table { width: 100%; border-collapse: collapse; }
  #${GUIDE_ID} th, #${GUIDE_ID} td {
    border: 1px solid #000; padding: 2mm; text-align: left; vertical-align: top;
  }
  #${GUIDE_ID} tr { break-inside: avoid; }
  #${GUIDE_ID} .notes { height: 18mm; }
  #${GUIDE_ID} .disclaimer { border: 1px solid #000; padding: 2mm; margin-top: 4mm; font-size: 9pt; }
}
`;

export function BallotGuide({
  title,
  society,
  date,
  place,
  isSample,
  agenda,
}: {
  title: string;
  society: string;
  date: string;
  place: string;
  isSample: boolean;
  agenda: BallotAgendaItem[];
}) {
  const [name, setName] = useState('');
  const hasIntentions = agenda.some(item => item.choice);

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
          />
          <HStack gap={2} wrap="wrap">
            <Button label="Printează ghidul" icon="print" onClick={() => window.print()} />
          </HStack>
        </VStack>
      </Card>

      <section id={GUIDE_ID} aria-hidden="true">
        <h1>Ghidul meu · {society}</h1>
        <p><strong>{title}</strong></p>
        <p>Data: {date} · Locul: {place}{isSample ? ' (agendă demonstrativă)' : ''}</p>
        {name.trim() && <p>Nume: {name.trim()}</p>}
        {!hasIntentions && (
          <p>
            Nu ai notat încă nicio intenție. Bifează alegerea ta în coloana dedicată, cu pixul,
            după ce citești fiecare punct.
          </p>
        )}
        <table>
          <thead>
            <tr>
              <th>Nr.</th>
              <th>Punct pe agendă</th>
              <th>Alegerea mea</th>
              <th>Notițe</th>
            </tr>
          </thead>
          <tbody>
            {agenda.map(item => {
              const choice = item.choice;
              return (
                <tr key={item.order}>
                  <td>{item.order}</td>
                  <td>{item.title}</td>
                  <td>
                    {choice
                      ? choiceLabels[choice]
                      : '☐ Pentru   ☐ Împotrivă   ☐ Abținere'}
                  </td>
                  <td className="notes" />
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="disclaimer">
          Acest ghid nu este un buletin de vot oficial și nu are valoare juridică. Votul se
          exprimă doar prin procedura societății. Intențiile tale rămân private.
        </p>
      </section>
    </>
  );
}
