import {useMediaQuery} from '@astryxdesign/core/hooks';
import {useLayoutEffect, useRef} from 'react';

// Attach to the existing content stack, outside any individual interactive control.
// A null key defers the entrance until the page is ready.
export function usePageEntrance<T extends HTMLElement = HTMLElement>(entryKey: string | null = 'mount') {
  const ref = useRef<T>(null);
  const motion = useMediaQuery('(prefers-reduced-motion: no-preference)');

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !motion || entryKey === null || !root.animate) return;

    const styles = getComputedStyle(root);
    const time = styles.getPropertyValue('--duration-medium').trim();
    const duration = parseFloat(time) * (time.endsWith('ms') ? 1 : 1000);
    const easing = styles.getPropertyValue('--ease-entrance');

    // Keep long documents together rather than animating every paragraph.
    const sections = root.childElementCount > 8 ? [root] : Array.from(root.children);
    const animations = sections.map((section, index) =>
      section.animate([
        {opacity: 0.35, translate: '0 var(--spacing-2)'},
        {opacity: 1, translate: 'none'},
      ], {duration, easing, delay: Math.min(index, 3) * duration / 10, fill: 'backwards'}),
    );
    return () => animations.forEach(animation => animation.cancel());
  }, [entryKey, motion]);

  return ref;
}
