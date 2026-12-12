import {Divider} from '@astryxdesign/core/Divider';
import {VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {useEffect, useRef} from 'react';
import {createPortal} from 'react-dom';
import type {MessageKey} from '../i18n/messages/ro';
import {useCopy} from '../i18n/provider';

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

const choiceKeys: Record<string, MessageKey> = {
  for: 'assembly.choiceFor',
  against: 'assembly.choiceAgainst',
  abstain: 'assembly.choiceAbstain',
};

export type ProxyPrintItem = {id: string; order: number; title: string};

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
  const copy = useCopy();
  const printed = useRef(false);
  const blank = copy.t('proxy.sheetBlank');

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
          <Heading level={1}>{copy.t('proxy.sheetTitle')}</Heading>
          <Text as="p"><strong>{society}</strong></Text>
          <Text as="p"><strong>{assemblyTitle}</strong></Text>
          <Text as="p">
            {copy.t('proxy.sheetDatePlace', {
              date,
              place,
              deadline: copy.date(proxyDeadline),
            })}
          </Text>

          <Text as="p">{copy.t('proxy.sheetMember', {name: memberName?.trim() || blank})}</Text>
          <Text as="p" data-proxy-line="">
            {copy.t('proxy.sheetHolder', {name: holderName.trim() || blank})}
          </Text>

          <Divider />
          <Heading level={2}>{copy.t('proxy.sheetInstructions')}</Heading>
          {agenda.length === 0 ? (
            <Text as="p">{copy.t('proxy.sheetNoItems')}</Text>
          ) : (
            agenda.map(item => (
              <Text as="p" key={item.id}>
                {copy.t('proxy.sheetLine', {
                  order: item.order,
                  title: item.title,
                  choice: choiceKeys[instructions[item.id]]
                    ? copy.t(choiceKeys[instructions[item.id]])
                    : copy.t('proxy.noInstruction'),
                })}
              </Text>
            ))
          )}

          <Divider />
          <Text as="p">{copy.t('proxy.sheetPower')}</Text>
          <Text as="p" data-proxy-line="">{copy.t('proxy.sheetSignature')}</Text>
          <Text as="p">{copy.t('proxy.sheetSignDate')}</Text>

          <Text as="p" data-proxy-disclaimer="">{copy.t('proxy.sheetDisclaimer')}</Text>
        </VStack>,
        document.body,
      )}
    </>
  );
}
