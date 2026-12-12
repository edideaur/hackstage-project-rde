import {VStack} from '@astryxdesign/core/Layout';
import {useRef, type PointerEvent} from 'react';

// The three semicircles in /icons/icon.svg. The holes grow from left to right.
const rows = [9, 15, 21].map((radius, row) => {
  const steps = 4 * (row + 1);
  return Array.from({length: steps + 1}, (_, index) => {
    const progress = index / steps;
    const angle = Math.PI * progress;
    const hole = 1.7 * progress;
    return {
      x: -radius * Math.cos(angle),
      y: -radius * Math.sin(angle),
      radius: (2.5 + hole) / 2,
      stroke: 2.5 - hole,
    };
  });
});

export function InteractiveLogo({motion}: {motion: boolean}) {
  const logo = useRef<SVGSVGElement>(null);

  function highlightRows() {
    const svg = logo.current;
    if (!svg || !motion) return;
    const styles = getComputedStyle(svg);
    const time = styles.getPropertyValue('--duration-medium').trim();
    const duration = parseFloat(time) * (time.endsWith('ms') ? 1 : 1000);
    const easing = styles.getPropertyValue('--ease-standard');
    svg.querySelectorAll('g').forEach((row, index) => {
      row.getAnimations().forEach(animation => animation.cancel());
      row.animate({opacity: [1, 0.6, 1]}, {duration, delay: index * duration / 6, easing});
    });
  }

  function highlightSeat(event: PointerEvent<SVGCircleElement>) {
    if (event.pointerType === 'touch') return;
    event.currentTarget.animate({opacity: [0.6, 1]}, {
      duration: 180,
      easing: getComputedStyle(event.currentTarget).getPropertyValue('--ease-standard'),
    });
  }

  return (
    <VStack
      as={motion ? 'button' : 'figure'}
      aria-label={motion ? 'Animează sigla Quorum' : 'Sigla Quorum'}
      width="min(84%, clamp(19rem, 42svh, 28rem))"
      style={{
        background: 'transparent',
        border: 'none',
        cursor: motion ? 'pointer' : 'default',
        borderRadius: 'var(--radius-page)',
        outlineOffset: 'var(--spacing-2)',
      }}
      onClick={motion ? highlightRows : undefined}>
      <svg
        ref={logo}
        viewBox="-25 -25 50 29"
        width="100%"
        aria-hidden="true"
        fill="none"
        stroke="var(--color-text-primary)"
        style={{overflow: 'visible'}}>
        {rows.map((row, index) => (
          <g key={index}>
            {row.map(({x, y, radius, stroke}, seat) => (
              <circle key={seat} cx={x} cy={y} r={radius} strokeWidth={stroke}
                pointerEvents="all" onPointerEnter={motion ? highlightSeat : undefined} />
            ))}
          </g>
        ))}
      </svg>
    </VStack>
  );
}
