import {useMediaQuery} from '@astryxdesign/core/hooks';
import {useLayoutEffect, useRef} from 'react';
import {motionTiming} from './motion';

// Attach to the existing content stack, outside any individual interactive control.
// A null key defers the entrance until the page is ready.
export function usePageEntrance<T extends HTMLElement = HTMLElement>(
  entryKey: string | null = 'mount',
  variant: 'page' | 'landing' = 'page',
) {
  const ref = useRef<T>(null);
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)');

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !motion || entryKey === null || !root.animate) return;

    const landing = variant === 'landing';
    const {duration, easing} = motionTiming(root, landing ? 'slow-min' : 'medium-max');

    // Let the logo lead the landing sequence. Keep long documents together.
    const sections = landing
      ? Array.from(root.querySelectorAll('[data-entrance], [data-entrance-group] > *'))
      : root.childElementCount > 8 ? [root] : Array.from(root.children);
    const animations = sections.map((section, index) => {
      const step = landing ? index + 1 : Math.min(index, 3);
      return section.animate([
        {opacity: landing ? 0 : 0.2, translate: landing ? '0 var(--spacing-4)' : '0 var(--spacing-3)'},
        {opacity: 1, translate: 'none'},
      ], {duration, easing, delay: step * duration / 10, fill: 'backwards'});
    });
    return () => animations.forEach(animation => animation.cancel());
  }, [entryKey, motion, variant]);

  return ref;
}
