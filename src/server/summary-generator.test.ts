import {describe, expect, test} from 'bun:test';
import {findRecommendation, retrieveChunks, validateSummary} from './summary-generator';

const chunks = [
  {page: 11, section: '3.4.3', text: 'Sursele digitale luate în considerare în cadrul procesului de repartiție se limitează exclusiv la YouTube.'},
  {page: 12, section: '3.5.5', text: 'Fiecare producător va raporta trimestrial, în format tabelar, veniturile nete și vizualizările obținute din sursa YouTube.'},
];

const valid = {
  one_line: 'Politica folosește doar YouTube ca sursă digitală.',
  explanation:
    'Politica prevede că sursele digitale se limitează la YouTube. Alte platforme nu intră în calcul prin această politică. ' +
    'Raportările producătorilor se fac trimestrial.',
  impact_performer: 'Utilizările de pe alte platforme nu sunt numărate prin această politică.',
  impact_songwriter: 'Calculul pentru drepturile tale conexe folosește doar datele YouTube.',
  impact_producer: 'Raportezi trimestrial veniturile și vizualizările YouTube.',
  citations: [{page: 11, quote: 'se limitează exclusiv la YouTube.'}],
};

describe('validateSummary', () => {
  test('accepts a complete summary with a verbatim citation', () => {
    const result = validateSummary(valid, chunks);
    expect(result.ok).toBe(true);
  });

  test('rejects a citation that is not verbatim on that page', () => {
    const result = validateSummary({...valid, citations: [{page: 12, quote: 'se limitează exclusiv la YouTube.'}]}, chunks);
    expect(result.ok).toBe(false);
  });

  test('rejects a missing page, a short quote and empty citations', () => {
    expect(validateSummary({...valid, citations: [{quote: 'se limitează exclusiv la YouTube.'}]}, chunks).ok).toBe(false);
    expect(validateSummary({...valid, citations: [{page: 11, quote: 'scurt'}]}, chunks).ok).toBe(false);
    expect(validateSummary({...valid, citations: []}, chunks).ok).toBe(false);
  });

  test('rejects missing fields and non-objects', () => {
    const {impact_producer: _omit, ...rest} = valid;
    expect(validateSummary(rest, chunks).ok).toBe(false);
    expect(validateSummary('text', chunks).ok).toBe(false);
    expect(validateSummary(null, chunks).ok).toBe(false);
  });

  test('requires a 3–5 sentence explanation', () => {
    expect(validateSummary({...valid, explanation: 'O singură propoziție.'}, chunks).ok).toBe(false);
    expect(validateSummary({...valid, explanation: 'Una. Două. Trei. Patru. Cinci. Șase.'}, chunks).ok).toBe(false);
  });

  test('rejects voting recommendations in any field', () => {
    const result = validateSummary({...valid, impact_performer: 'Ar trebui să votezi pentru acest punct.'}, chunks);
    expect(result.ok).toBe(false);
  });
});

describe('findRecommendation', () => {
  test('flags directive phrasing but not descriptive phrasing', () => {
    expect(findRecommendation('Îți recomand să votezi împotrivă.')).not.toBeNull();
    expect(findRecommendation('Votează pentru.')).not.toBeNull();
    expect(findRecommendation('Politica prevede o raportare trimestrială.')).toBeNull();
    expect(findRecommendation('Documentul spune că votul se exprimă prin procedura societății.')).toBeNull();
  });
});

describe('retrieveChunks', () => {
  test('ranks chunks by keyword overlap', () => {
    const hits = retrieveChunks('raportare trimestrială producători YouTube', chunks);
    expect(hits[0]?.page).toBe(12);
  });
});
