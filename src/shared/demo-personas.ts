export const demoPersonas = ['member', 'artist', 'label', 'publisher', 'analyst', 'proposer'] as const;
export type DemoPersona = typeof demoPersonas[number];

export function isDemoPersona(value: unknown): value is DemoPersona {
  return typeof value === 'string' && demoPersonas.some(persona => persona === value);
}

export type DemoLaunch = {memberId: string; workspaceId: string; path: string};
