import {VStack} from '@astryxdesign/core/Layout';
import {useId, useLayoutEffect, useRef, type PointerEvent} from 'react';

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

type LogoProps = {
  motion: boolean;
  onChangeColor: () => void;
};

export function InteractiveLogo({motion, onChangeColor}: LogoProps) {
  const gradient = useId();
  const logo = useRef<SVGSVGElement>(null);

  function spring(entering: boolean) {
    const svg = logo.current;
    if (!svg || !motion) return;
    const styles = getComputedStyle(svg);
    const time = styles.getPropertyValue('--duration-slow-min').trim();
    const duration = parseFloat(time) * (time.endsWith('ms') ? 1 : 1000);
    svg.querySelectorAll('circle').forEach((circle, index) => {
      const {x, y, delay} = dots[index];
      circle.getAnimations().forEach(animation => animation.cancel());
      circle.animate([
        entering ? {opacity: 0, transform: 'translateY(45%) scale(0.55)'} : {transform: 'none'},
        {transform: `translate(${x * 3}%, ${y * 3}%) scale(1.05)`, offset: 0.4},
        {transform: 'none'},
      ], {duration, delay: delay * duration, easing: 'ease-in-out', fill: 'backwards'});
    });
  }

  useLayoutEffect(() => {
    const svg = logo.current;
    spring(true);
    return () => svg?.getAnimations({subtree: true}).forEach(animation => animation.cancel());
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
      group.style.transform = `translate(${dx * force * 9}%, ${dy * force * 9}%) scale(${1 + force * 0.14})`;
    });
  }

  return (
    <VStack
      as="button"
      aria-label="Schimbă culoarea siglei Quorum"
      width="min(84%, clamp(19rem, 42svh, 28rem))"
      style={{background: 'transparent', border: 'none', cursor: 'pointer', borderRadius: 'var(--radius-page)'}}
      onPointerMove={follow}
      onPointerLeave={() => follow()}
      onPointerCancel={() => follow()}
      onClick={() => {
        onChangeColor();
        spring(false);
      }}>
      <svg ref={logo} viewBox="-25 -25 50 29" width="100%" aria-hidden="true" style={{overflow: 'visible'}}>
        <defs>
          <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="-24" y1="-16" x2="24" y2="0">
            <stop stopColor="var(--color-text-primary)" />
            <stop offset="0.4" stopColor="var(--color-quorum-start)" />
            <stop offset="1" stopColor="var(--color-quorum-end)" />
          </linearGradient>
        </defs>
        {dots.map(({x, y, radius, stroke}, index) => (
          <g key={index} style={{
            transformBox: 'fill-box',
            transformOrigin: 'center',
            transition: motion ? 'transform var(--duration-medium) var(--ease-entrance)' : 'none',
          }}>
            <circle
              cx={x} cy={y} r={radius}
              fill="none" stroke={`url(#${gradient})`} strokeWidth={stroke}
              style={{transformBox: 'fill-box', transformOrigin: 'center'}}
            />
          </g>
        ))}
      </svg>
    </VStack>
  );
}
