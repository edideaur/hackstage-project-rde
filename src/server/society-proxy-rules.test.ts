import {describe, expect, test} from 'bun:test';
import {societySeeds} from './seed';

// Public statute research (EDI-32/33/34). The in-app proxy rules must match the
// quoted statute text in docs/society-research/*.md; update both together.
describe('society proxy rules', () => {
  const rules = Object.fromEntries(societySeeds.map(society => [society.id, society.proxyRules]));

  test('UPFR caps a proxy holder at two members', () => {
    expect(rules['upfr']).toMatchObject({
      maxMembersPerHolder: 2,
      hasMemberCap: true,
      status: 'confirmed',
    });
  });

  test('UCMR-ADA allows one member per proxy holder, notarised two days ahead', () => {
    expect(rules['ucmr-ada']).toMatchObject({
      maxMembersPerHolder: 1,
      hasMemberCap: true,
      status: 'confirmed',
    });
    expect(String(rules['ucmr-ada']?.deadline)).toContain('2 zile');
  });

  test('CREDIDAM has no statutory cap, a notarised proxy and a 25-day deadline', () => {
    expect(rules['credidam']).toMatchObject({
      maxMembersPerHolder: null,
      hasMemberCap: false,
      status: 'confirmed',
    });
    expect(String(rules['credidam']?.deadline)).toContain('25 de zile');
  });
});
