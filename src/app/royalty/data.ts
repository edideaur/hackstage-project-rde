import type {DemoLaunch, DemoPersona} from '../../shared/demo-personas';
import {ApiError} from '../i18n/api-error';

export const workspacePreferenceKey = (memberId: string) => `quorum_workspace:${memberId}`;

export async function openDemoPersona(persona: DemoPersona, language?: string) {
  const response = await fetch('/api/demo/start', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {'Content-Type': 'application/json', ...(language ? {'Accept-Language': language} : {})},
    body: JSON.stringify({persona}),
  });
  const data = await response.json();
  if (!response.ok) throw new ApiError(data?.message ?? '', response.status);
  const launch = data as DemoLaunch;
  if (launch.workspaceId) {
    try { sessionStorage.setItem(workspacePreferenceKey(launch.memberId), launch.workspaceId); } catch { /* Optional preference. */ }
  }
  window.location.assign(launch.path);
}

const root = '/api/royalty';
export async function royaltyRequest<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch(`${root}/${path}`, {
    method,
    cache: 'no-store',
    credentials: 'same-origin',
    headers: body && !form ? {'Content-Type': 'application/json'} : undefined,
    body: form ? body : body ? JSON.stringify(body) : undefined,
    signal,
  });
  const value = await response.json();
  if (!response.ok) throw new ApiError(value.message ?? '', response.status, value.code);
  return value as T;
}

export async function demoFile(name: string) {
  const response = await fetch(`${root}/demo-file?name=${encodeURIComponent(name)}`, {cache: 'no-store'});
  if (!response.ok) throw new Error();
  const filename = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1];
  if (!filename) throw new Error();
  return new File([await response.blob()], filename, {type: response.headers.get('Content-Type') ?? undefined});
}
