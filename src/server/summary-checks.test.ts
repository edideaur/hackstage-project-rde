import {describe, expect, test} from 'bun:test';
import {
  buildReport,
  checkNeutrality,
  checkNeutralityPhrases,
  verifyCitations,
  type SourceChunk,
} from './summary-checks';

// Real text from the UPFR Politica Generală de Repartiție 2026, on the pages
// where the PDF has it (verified by `bun run ingest:upfr`). No network needed.
const chunks: SourceChunk[] = [
  {
    page: 11,
    section: '3.4.3',
    text:
      '3.4.2. În cazul remunerațiilor colectate din utilizarea fonogramelor comunicate public, UPFR utilizează și informații din mediul digital în distribuție. ' +
      '3.4.3. Sursele digitale luate în considerare în cadrul procesului de repartiție se limitează exclusiv la YouTube.',
  },
  {
    page: 12,
    section: '3.5.5',
    text:
      '3.5.5. Fiecare producător va raporta trimestrial, în format tabelar, veniturile nete și vizualizările obținute din sursa YouTube. ' +
      'Termenul de comunicare al acestor rapoarte este de 45 de zile de la încheierea trimestrului.',
  },
  {
    page: 13,
    section: '3.6',
    text: '57,13% se repartizează conform influenței ascultării fonogramelor din sursa YouTube.',
  },
];

const q11 = 'Sursele digitale luate în considerare în cadrul procesului de repartiție se limitează exclusiv la YouTube.';
const q12 = 'Termenul de comunicare al acestor rapoarte este de 45 de zile de la încheierea trimestrului.';
const q13 = '57,13% se repartizează conform influenței ascultării fonogramelor din sursa YouTube.';

describe('verifyCitations: real quotes', () => {
  test('passes each real quote on its own page', () => {
    const result = verifyCitations([{page: 11, quote: q11}, {page: 12, quote: q12}, {page: 13, quote: q13}], chunks);
    expect(result.every(check => check.ok)).toBe(true);
  });

  test('tolerates PDF whitespace, quote-style and case noise', () => {
    const noisy = '  sursele   digitale luate în considerare\nîn cadrul procesului de repartiție se limitează exclusiv la YouTube. ';
    expect(verifyCitations([{page: 11, quote: noisy}], chunks)[0].ok).toBe(true);
  });

  test('passes a partial quote that is a verbatim substring', () => {
    expect(verifyCitations([{page: 11, quote: 'se limitează exclusiv la YouTube.'}], chunks)[0].ok).toBe(true);
  });
});

describe('verifyCitations: deliberately wrong', () => {
  test('a wrong page fails and reports where the quote actually is', () => {
    const [check] = verifyCitations([{page: 11, quote: q12}], chunks);
    expect(check.ok).toBe(false);
    expect(check.reason).toBe('found_on_other_page');
    expect(check.foundOnPage).toBe(12);
  });

  test('an altered word fails', () => {
    const [check] = verifyCitations([{page: 11, quote: q11.replace('exclusiv', 'inclusiv')}], chunks);
    expect(check.ok).toBe(false);
    expect(check.reason).toBe('not_verbatim');
  });

  test('an altered number fails', () => {
    expect(verifyCitations([{page: 13, quote: q13.replace('57,13%', '58,13%')}], chunks)[0].ok).toBe(false);
    expect(verifyCitations([{page: 12, quote: q12.replace('45 de zile', '30 de zile')}], chunks)[0].ok).toBe(false);
  });

  test('a paraphrase fails', () => {
    const paraphrase = 'Doar YouTube este luat în calcul ca sursă digitală la repartiție.';
    expect(verifyCitations([{page: 11, quote: paraphrase}], chunks)[0].ok).toBe(false);
  });

  test('tolerates non-breaking spaces and missing diacritics', () => {
    const withoutDiacritics =
      'Sursele digitale luate in considerare in cadrul procesului de repartitie se limiteaza exclusiv la YouTube.';
    expect(verifyCitations([{page: 11, quote: withoutDiacritics}], chunks)[0].ok).toBe(true);
    const withNbsp = q11.replace('digitale ', 'digitale\u00A0');
    expect(verifyCitations([{page: 11, quote: withNbsp}], chunks)[0].ok).toBe(true);
  });

  test('a quote cut inside a word fails as truncated', () => {
    const cutAtEnd = 'Sursele digitale luate în considerare în cadrul procesului de reparti';
    const cutAtStart = 'ursele digitale luate în considerare în cadrul procesului de repartiție se limitează exclusiv la YouTube.';
    for (const quote of [cutAtEnd, cutAtStart]) {
      const [check] = verifyCitations([{page: 11, quote}], chunks);
      expect(check.ok).toBe(false);
      expect(check.reason).toBe('truncated_quote');
    }
  });

  test('a page that is not in the document fails', () => {
    expect(verifyCitations([{page: 99, quote: q11}], chunks)[0].reason).toBe('page_not_in_document');
    expect(verifyCitations([{page: 99, quote: 'text care nu există nicăieri în document'}], chunks)[0].reason).toBe('page_not_in_document');
  });

  test('a very short quote and an invalid page fail', () => {
    expect(verifyCitations([{page: 11, quote: 'YouTube'}], chunks)[0].reason).toBe('quote_too_short');
    expect(verifyCitations([{page: 0, quote: q11}], chunks)[0].reason).toBe('invalid_page');
    expect(verifyCitations([{page: 1.5, quote: q11}], chunks)[0].reason).toBe('invalid_page');
  });
});

describe('neutrality phrase list', () => {
  test('flags "ar trebui să votezi pentru", with and without diacritics', () => {
    for (const text of ['Ar trebui să votezi pentru acest punct.', 'ar trebui sa votezi pentru', 'Credem că n-ar trebui să votezi împotrivă.']) {
      expect(checkNeutralityPhrases({explanation: text}).length).toBeGreaterThan(0);
    }
  });

  test('flags other recommendation and judgment language', () => {
    for (const text of [
      'Votează împotrivă.',
      'Îți recomand să aprobi propunerea.',
      'Vă sugerez să respingeți.',
      'Este o decizie bună pentru artiști.',
      'Acest punct merită respins.',
    ]) {
      expect(checkNeutralityPhrases({explanation: text}).length).toBeGreaterThan(0);
    }
  });

  test('flags the remaining phrases from the trust-layer list', () => {
    for (const text of [
      'Trebuie să votezi pentru acest punct.',
      'Acesta este cel mai bun punct de pe agendă.',
      'Aceasta este cea mai bună variantă.',
      'Evident că schimbarea este necesară.',
    ]) {
      expect(checkNeutralityPhrases({explanation: text}).length).toBeGreaterThan(0);
    }
  });

  test('does not over-flag similar descriptive wording', () => {
    expect(checkNeutralityPhrases({explanation: 'Cea mai mare parte a sumei se repartizează după YouTube.'})).toEqual([]);
    expect(checkNeutralityPhrases({explanation: 'Documentul descrie ce trebuie raportat trimestrial.'})).toEqual([]);
  });

  test('reports the field it was found in', () => {
    const flags = checkNeutralityPhrases({one_line: 'Politica prevede raportare.', impact_producer: 'Ar trebui să votezi pentru.'});
    expect(flags.map(flag => flag.field)).toEqual(['impact_producer']);
    expect(flags[0].source).toBe('phrase_list');
  });

  test('does not flag descriptive language', () => {
    for (const text of [
      'Politica prevede că sursele digitale se limitează la YouTube.',
      'Documentul spune că votul se exprimă prin procedura societății.',
      'Producătorii raportează trimestrial veniturile și vizualizările.',
      'Dacă ești interpret, calculul tău depinde doar de datele YouTube.',
    ]) {
      expect(checkNeutralityPhrases({explanation: text})).toEqual([]);
    }
  });
});

describe('neutrality model check (stubbed, no network)', () => {
  const fields = {one_line: 'Politica prevede raportare.', explanation: 'Este clar o schimbare periculoasă.'};

  test('without a model, uses the phrase list only', async () => {
    const result = await checkNeutrality(fields);
    expect(result.method).toBe('phrase_list');
  });

  test('a model can add flags the phrase list cannot see', async () => {
    const result = await checkNeutrality(fields, async () => ({
      flags: [{field: 'explanation', text: 'schimbare periculoasă', reason: 'judecată de valoare'}],
    }));
    expect(result.method).toBe('model');
    expect(result.flags).toHaveLength(1);
    expect(result.flags[0].source).toBe('model');
  });

  test('the phrase list still runs when the model finds nothing', async () => {
    const result = await checkNeutrality({explanation: 'Ar trebui să votezi pentru.'}, async () => ({flags: []}));
    expect(result.method).toBe('model');
    expect(result.flags).toHaveLength(1);
    expect(result.flags[0].source).toBe('phrase_list');
  });

  test('a failing or malformed model falls back to the phrase list', async () => {
    const throwing = await checkNeutrality({explanation: 'Ar trebui să votezi pentru.'}, async () => {
      throw new Error('timeout');
    });
    expect(throwing.method).toBe('phrase_list');
    expect(throwing.flags).toHaveLength(1);

    const malformed = await checkNeutrality({explanation: 'Neutru.'}, async () => ({unexpected: true}));
    expect(malformed.method).toBe('phrase_list');
    const unknownField = await checkNeutrality({explanation: 'Neutru.'}, async () => ({
      flags: [{field: 'nu_exista', text: 'x', reason: 'y'}],
    }));
    expect(unknownField.method).toBe('phrase_list');
  });
});

describe('buildReport', () => {
  const ok = verifyCitations([{page: 11, quote: q11}], chunks);
  const bad = verifyCitations([{page: 11, quote: q12}], chunks);

  test('passes only when every citation is verified and nothing is flagged', () => {
    expect(buildReport(ok, {method: 'phrase_list', flags: []}).passed).toBe(true);
    expect(buildReport(bad, {method: 'phrase_list', flags: []}).passed).toBe(false);
    expect(buildReport(ok, {method: 'phrase_list', flags: [{field: 'a', text: 'b', reason: 'c', source: 'phrase_list'}]}).passed).toBe(false);
    expect(buildReport([], {method: 'phrase_list', flags: []}).passed).toBe(false);
  });
});
