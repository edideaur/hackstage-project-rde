import {Icon} from '@astryxdesign/core/Icon';
import type {SVGProps} from 'react';

function QuorumMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="-1 9 50 29">
      <rect
        x="-1"
        y="9"
        width="50"
        height="29"
        fill="currentColor"
        style={{mask: 'url(/icons/icon.svg?v=2) center / contain no-repeat'}}
      />
    </svg>
  );
}

export function QuorumLogo() {
  return <Icon icon={QuorumMark} color="primary" size="lg" style={{width: 'var(--spacing-10)'}} />;
}
