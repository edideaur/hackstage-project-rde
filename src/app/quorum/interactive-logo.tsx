import {VStack} from '@astryxdesign/core/Layout';
import {useLayoutEffect, useRef, type MouseEvent, type PointerEvent} from 'react';
import {motionTiming} from '../motion';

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

  useLayoutEffect(() => {
    const svg = logo.current;
    if (!motion || !svg?.animate) return;
    const {duration, easing} = motionTiming(svg, 'slow-min');
    // Unfold each arc from its apex, starting with the inner row.
    svg.querySelectorAll('g').forEach((row, index) => {
      row.querySelectorAll('circle').forEach((seat, column) => {
        const distance = Math.abs(column - (row.childElementCount - 1) / 2);
        seat.animate({scale: ['0.5', '1'], opacity: [0, 1]}, {
          duration, easing, delay: (index * 2 + distance) * duration / 24, fill: 'backwards',
        });
      });
    });
    return () => svg.getAnimations({subtree: true}).forEach(animation => animation.cancel());
  }, [motion]);

  function ripple(event: MouseEvent) {
    const svg = logo.current;
    if (!svg?.animate) return;
    const matrix = svg.getScreenCTM();
    // Keyboard activation sends no pointer coordinates.
    const origin = event.detail && matrix
      ? new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
      : {x: 0, y: 0};
    const {duration, easing} = motionTiming(svg, 'medium-max');
    svg.querySelectorAll('circle').forEach(seat => {
      const distance = Math.hypot(seat.cx.baseVal.value - origin.x, seat.cy.baseVal.value - origin.y);
      seat.animate([
        {transform: 'scale(1)', easing: 'ease-in-out'},
        {transform: 'scale(0.74)', offset: 0.32, easing},
        {transform: 'scale(1.05)', offset: 0.72, easing: 'ease-in-out'},
        {transform: 'scale(1)'},
      ], {duration, delay: duration * distance / svg.viewBox.baseVal.width, composite: 'add'});
    });
  }

  function highlightSeat(event: PointerEvent<SVGCircleElement>) {
    const seat = event.currentTarget;
    if (event.pointerType === 'touch' || !seat.animate || seat.getAnimations().length) return;
    const {duration, easing} = motionTiming(seat, 'medium');
    seat.animate([
      {transform: 'scale(1)', easing},
      {transform: 'scale(1.12)', offset: 0.4, easing: 'ease-in-out'},
      {transform: 'scale(1)'},
    ], {duration});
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
      onClick={motion ? ripple : undefined}>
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
                style={{transformBox: 'fill-box', transformOrigin: 'center'}}
                pointerEvents="all" onPointerEnter={motion ? highlightSeat : undefined} />
            ))}
          </g>
        ))}
      </svg>
    </VStack>
  );
}
