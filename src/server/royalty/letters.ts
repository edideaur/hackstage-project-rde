import type {Issue} from '../../shared/royalty';
import {issueClaimParagraph} from '../ai/royalty';
import {findRecommendation} from '../summary-checks';

const money = (bani: number) => `${(bani / 100).toFixed(2).replace('.', ',')} lei`;

const oneLine = (text: string) => text.replace(/[\s|]+/g, ' ').trim();

export async function claimDraft(issue: Issue, societyName: string, synthetic: boolean) {
  const {work, statement, usage} = issue.evidence;
  const paragraph = synthetic ? null : await issueClaimParagraph(issue);
  const lines = [
    `Către serviciul pentru membri al ${oneLine(societyName)},`,
    '',
    `Vă rog să verificați repartizarea pentru ${work ? `„${oneLine(work.title)}”` : 'veniturile din străinătate'}, ${issue.period}${issue.country ? `, ${issue.country}` : ''}.`,
    ...(paragraph ? [paragraph] : []),
    '',
    'Surse | Perioadă | Valoare',
    ...usage.map(row => `YouTube · ${row.id} | ${row.month} | ${row.views} vizualizări`),
    ...statement.map(row => `${oneLine(row.file)}, rândul ${row.row} | ${row.period} | ${money(row.paidBani)}`),
    '',
    issue.atStakeBani === null ? 'Suma care poate fi atribuită acestei situații nu este confirmată.'
      : `Diferența estimată de verificat este de ${money(issue.atStakeBani)}.`,
    'Vă rog să îmi transmiteți detaliile pe rând, cu piesa, teritoriul, perioada, suma și stadiul repartizării.',
    '',
    'Cu stimă,',
    '[Numele membrului]',
  ];
  // Keep uploaded titles and filenames from introducing instructions in the letter.
  return lines.filter(line => !findRecommendation(line)).join('\n');
}
