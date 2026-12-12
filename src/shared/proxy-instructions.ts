// What the member does with a downloaded proxy. Shown on the page and printed
// on the PDF, so both always say the same thing.
export const proxyCopyNotice =
  'Quorum nu primește procura semnată și nu o trimite societății sau mandatarului.';

export function proxyInstructionSteps(deadlineLabel: string | null): string[] {
  return [
    'Verifică datele de pe procură și compară-le cu formularul oficial al societății.',
    'Printează procura și semnează-o olograf, cu data completată.',
    deadlineLabel
      ? `Trimite-o mandatarului tău până la ${deadlineLabel}, în modul cerut de convocatorul oficial.`
      : 'Trimite-o mandatarului tău până la termenul din convocatorul oficial.',
    'Păstrează o copie pentru tine.',
  ];
}
