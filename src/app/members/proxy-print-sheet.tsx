import {Divider} from '@astryxdesign/core/Divider';
import {VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {useEffect, useRef} from 'react';
import {createPortal} from 'react-dom';

// Print-and-sign fallback. Astryx has no print stylesheet surface, so the sheet
// keeps a small print-only rule set, scoped to html[data-print-sheet="proxy"] so
// the ballot guide on the same page never prints at the same time. The browser
// print dialog is also the "save as PDF" path, which needs no PDF dependency.
const printCss = `
@media screen {
  [data-proxy-sheet] { display: none; }
}
@media print {
  html[data-print-sheet="proxy"] body > *:not([data-proxy-sheet]) { display: none !important; }
  html[data-print-sheet="proxy"] [data-proxy-sheet] {
    display: flex !important; position: static; flex-direction: column; gap: 3mm;
    width: auto; background: #fff; color: #000;
    font-family: system-ui, sans-serif; font-size: 11pt; line-height: 1.35;
  }
  html[data-print-sheet="proxy"] [data-proxy-sheet] * { color: #000 !important; }
  html[data-print-sheet="proxy"] [data-proxy-sheet] h1 { font-size: 18pt; margin: 0 0 2mm; }
  html[data-print-sheet="proxy"] [data-proxy-sheet] h2 { font-size: 12pt; margin: 0; }
  html[data-print-sheet="proxy"] [data-proxy-sheet] p { margin: 0 0 2mm; }
  html[data-print-sheet="proxy"] [data-proxy-sheet] [data-proxy-line] { min-height: 6mm; }
  html[data-print-sheet="proxy"] [data-proxy-sheet] [data-proxy-disclaimer] {
    border: 1px solid #000; padding: 2mm; margin-top: 4mm; font-size: 9pt;
  }
}
`;

const choiceLabels: Record<string, string> = {
  for: 'Pentru',
  against: 'Împotrivă',
  abstain: 'Abținere',
};

export type ProxyPrintItem = {id: string; order: number; title: string};

function formatDate(value: string | null) {
  if (!value) return 'Neconfirmat';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Neconfirmat';
  return new Intl.DateTimeFormat('ro-RO', {day: 'numeric', month: 'long', year: 'numeric'}).format(date);
}

export function ProxyPrintSheet({
  society,
  memberName,
  holderName,
  assemblyTitle,
  date,
  place,
  proxyDeadline,
  agenda,
  instructions,
  onClose,
}: {
  society: string;
  memberName: string | null;
  holderName: string;
  assemblyTitle: string;
  date: string;
  place: string;
  proxyDeadline: string | null;
  agenda: ProxyPrintItem[];
  instructions: Record<string, string>;
  onClose: () => void;
}) {
  const printed = useRef(false);

  useEffect(() => {
    if (printed.current) return;
    printed.current = true;
    document.documentElement.setAttribute('data-print-sheet', 'proxy');
    const finish = () => {
      document.documentElement.removeAttribute('data-print-sheet');
      onClose();
    };
    window.addEventListener('afterprint', finish, {once: true});
    const frame = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('afterprint', finish);
      document.documentElement.removeAttribute('data-print-sheet');
    };
    // The sheet mounts only after an explicit print action; one print is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <style>{printCss}</style>
      {createPortal(
        <VStack data-proxy-sheet="" gap={3} hAlign="start" width="100%" aria-hidden="true">
          <Heading level={1}>Procură · model orientativ</Heading>
          <Text as="p"><strong>{society}</strong></Text>
          <Text as="p"><strong>{assemblyTitle}</strong></Text>
          <Text as="p">
            Data: {date} · Locul: {place} · Termen procuri: {formatDate(proxyDeadline)}
          </Text>

          <Text as="p">Membru: {memberName?.trim() || '________________________________________'}</Text>
          <Text as="p" data-proxy-line="">
            Mandatar: {holderName.trim() || '________________________________________'}
          </Text>

          <Divider />
          <Heading level={2}>Instrucțiunile mele de vot</Heading>
          {agenda.length === 0 ? (
            <Text as="p">Nu există puncte aprobate pe agendă.</Text>
          ) : (
            agenda.map(item => (
              <Text as="p" key={item.id}>
                {item.order}. {item.title} — {choiceLabels[instructions[item.id]] ?? 'fără instrucțiune'}
              </Text>
            ))
          )}

          <Divider />
          <Text as="p">
            Prin prezenta împuternicesc mandatarul să mă reprezinte la adunarea de mai sus și să
            voteze conform instrucțiunilor scrise aici.
          </Text>
          <Text as="p" data-proxy-line="">Semnătura mea: ______________________________________</Text>
          <Text as="p">Data semnării: _____________________________________</Text>

          <Text as="p" data-proxy-disclaimer="">
            Acest document este un model orientativ generat de Quorum, nu un formular oficial al
            societății. Nu are valoare juridică fără semnătura ta și fără respectarea regulilor
            societății. Quorum nu este furnizor de servicii de încredere calificat, nu primește
            procura semnată și nu o trimite în locul tău.
          </Text>
        </VStack>,
        document.body,
      )}
    </>
  );
}
