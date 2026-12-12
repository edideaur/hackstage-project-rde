// Reserved English key namespace for the demo path (EDI-27).
//
// Nothing imports this file yet. The Romanian copy stays inline in the pages
// until the localisation work (EDI-58) decides how strings are loaded. These
// keys only reserve the names so the English translation can be added later
// without renaming anything. Keys are `area.screen.element`; values are the
// English source text, which is NOT used by the UI.
//
// Sample (demo) data is always labelled "demonstrativ" in Romanian and
// "sample" in English. Never present sample content as official.
export const reservedEnglishKeys = {
  'demo.label': 'Sample',
  'demo.assembly.title': 'UPFR General Assembly (sample)',
  'demo.assembly.place': 'Sample venue (Bucharest) · to be confirmed from the official notice',
  'demo.assembly.banner.title': 'Sample agenda',
  'demo.assembly.banner.body':
    'The items are drawn from public documents but are not an official notice yet. The assembly date is to be confirmed.',
  'demo.assembly.counts': 'These figures are sample data.',
  'demo.proposal.banner.title': 'Sample proposal',
  'demo.proposal.banner.body':
    'The text and sources are real, but the proposal has not been sent to the society. The real threshold in the society statute is to be confirmed.',
  'demo.proposal.proposer': 'Quorum team (sample)',
  'demo.proposal.thresholdLabel': 'sample threshold',
  'demo.proposal.thresholdNote':
    'Sample threshold chosen for the example. The real threshold in the UPFR statute is to be confirmed.',
  'proposal.thresholdLabel': 'statutory threshold',
  'demo.home.banner.title': 'Hackathon prototype',
  'demo.home.banner.body':
    'The assembly, proposal, backings, vote intentions and amounts shown are sample data until the official notice is confirmed. Quorum does not hold votes and does not receive proxies.',
  'demo.home.subtitle': 'You can read everything without an account.',
  'demo.home.earnings.note': 'In the prototype, the figures are sample data.',
  'demo.earnings.badge': 'Sample',
} as const;

export type ReservedEnglishKey = keyof typeof reservedEnglishKeys;
