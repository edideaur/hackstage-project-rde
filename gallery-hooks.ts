import {useAnimator, useMediaQuery} from '@astryxdesign/core/hooks';
import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import type {GalleryImage} from './gallery-data';

type GalleryState =
  | {status: 'loading'}
  | {status: 'error'}
  | {status: 'unauthenticated'}
  | {status: 'ready'; images: GalleryImage[]};

export function useGallery(inWorkspace: boolean) {
  const [gallery, setGallery] = useState<GalleryState>({status: 'loading'});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();

    async function loadGallery() {
      try {
        const endpoint = inWorkspace ? '/api/workspace/gallery' : '/api/gallery';
        const response = await fetch(endpoint, {signal: request.signal});
        if (request.signal.aborted) return;
        if (inWorkspace && response.status === 401) {
          setGallery({status: 'unauthenticated'});
          return;
        }
        if (!response.ok) {
          throw new Error(`Gallery request returned ${response.status}`);
        }
        const images: GalleryImage[] = await response.json();
        if (!request.signal.aborted) {
          setGallery({status: 'ready', images});
        }
      } catch {
        if (!request.signal.aborted) {
          setGallery({status: 'error'});
        }
      }
    }

    void loadGallery();
    return () => request.abort();
  }, [attempt, inWorkspace]);

  function retry() {
    setGallery({status: 'loading'});
    setAttempt(previous => previous + 1);
  }

  return {gallery, retry};
}

export type GalleryRequest = ReturnType<typeof useGallery>;

export function useEntrance(entryKey: string | null, lift = false) {
  const ref = useRef<HTMLElement>(null);
  const animator = useAnimator(ref);
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || entryKey === null || reduceMotion) {
      return;
    }

    const spacing = lift
      ? getComputedStyle(element).getPropertyValue('--spacing-2')
      : '0';
    const rest = {opacity: 1, y: 0};
    animator.set({opacity: 0, y: Number.parseFloat(spacing) || 0});
    void animator.animate(rest);

    return () => animator.set(rest);
  }, [animator, entryKey, lift, reduceMotion]);

  return ref;
}
