import {VStack} from '@astryxdesign/core/Layout';
import {useLayoutEffect, useRef, type PointerEvent} from 'react';

// The three semicircles in /icons/icon.svg. The holes grow from left to right.
const dots = [9, 15, 21].flatMap((radius, row) => {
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
      delay: progress * 0.4 + row * 0.07,
    };
  });
});

export function InteractiveLogo({motion}: {motion: boolean}) {
  const logo = useRef<SVGSVGElement>(null);

  function spring() {
    const svg = logo.current;
    if (!svg || !motion) return;
    const styles = getComputedStyle(svg);
    const time = styles.getPropertyValue('--duration-slow-min').trim();
    const duration = parseFloat(time) * (time.endsWith('ms') ? 1 : 1000);
    svg.querySelectorAll('circle').forEach((circle, index) => {
      const {x, y, delay} = dots[index];
      circle.getAnimations().forEach(animation => animation.cancel());
      circle.animate([
        {transform: 'none', easing: 'ease-out'},
        {transform: `translate(${x * 2}%, ${y * 2}%) scale(1.05)`, offset: 0.4, easing: 'ease-in-out'},
        {transform: 'none'},
      ], {duration, delay: delay * duration});
    });
  }

  useLayoutEffect(() => {
    const svg = logo.current;
    spring();
    return () => {
      svg?.getAnimations({subtree: true}).forEach(animation => animation.cancel());
      svg?.querySelectorAll('g').forEach(group => group.style.removeProperty('transform'));
    };
  }, [motion]);

  function follow(event?: PointerEvent<HTMLElement>) {
    const svg = logo.current;
    if (!svg || !motion || event?.pointerType === 'touch') return;
    const box = svg.getBoundingClientRect();
    const scale = 50 / box.width;
    const px = event ? (event.clientX - box.left) * scale - 25 : 0;
    const py = event ? (event.clientY - box.top) * scale - 25 : 0;
    svg.querySelectorAll('g').forEach((group, index) => {
      const dx = dots[index].x - px;
      const dy = dots[index].y - py;
      const force = event ? Math.exp(-(dx * dx + dy * dy) / 80) : 0;
      group.style.transform = `translate(${dx * force * 6}%, ${dy * force * 6}%) scale(${1 + force * 0.12})`;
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
      onPointerMove={follow}
      onPointerLeave={() => follow()}
      onPointerCancel={() => follow()}
      onClick={motion ? spring : undefined}>
      <svg
        ref={logo}
        viewBox="-25 -25 50 29"
        width="100%"
        aria-hidden="true"
        fill="none"
        stroke="var(--color-text-primary)"
        style={{overflow: 'visible'}}>
        {dots.map(({x, y, radius, stroke}, index) => (
          <g key={index} style={{
            transformBox: 'stroke-box',
            transformOrigin: 'center',
            transition: motion ? 'transform var(--duration-medium) var(--ease-entrance)' : 'none',
          }}>
            <circle
              cx={x} cy={y} r={radius}
              strokeWidth={stroke}
              style={{transformBox: 'stroke-box', transformOrigin: 'center'}}
            />
          </g>
        ))}
      </svg>
    </VStack>
  );
}
