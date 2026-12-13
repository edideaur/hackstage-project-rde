export const demoPersonas = ['member', 'artist', 'label', 'publisher', 'analyst', 'proposer', 'operator'] as const;
export type DemoPersona = typeof demoPersonas[number];

export function isDemoPersona(value: unknown): value is DemoPersona {
  return typeof value === 'string' && demoPersonas.some(persona => persona === value);
}

export type DemoLaunch = {memberId: string; workspaceId?: string; path: string};

export type DemoReviewStatus = 'needs_review' | 'approved' | 'changes_requested';
export type DemoReviewItem = {
  id: string;
  title: string;
  summary: string;
  status: DemoReviewStatus;
  revision: number;
  source: string;
  sourceUrl: string;
  citation: {page: number; quote: string} | null;
};
