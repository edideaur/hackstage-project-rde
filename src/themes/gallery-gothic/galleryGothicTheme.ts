import {defineTheme} from '@astryxdesign/core/theme';
import {gothicIconRegistry, gothicTheme} from '@astryxdesign/theme-gothic/built';
import {neutralTheme} from '@astryxdesign/theme-neutral/built';

const neutralTypography = Object.fromEntries(
  Object.entries(neutralTheme.tokens).filter(
    ([token]) => token.startsWith('--font-') || token.startsWith('--text-'),
  ),
);

const controlMotion = {
  base: {
    transitionProperty: 'transform, color, background-color',
    transitionDuration: 'var(--duration-fast-min)',
    transitionTimingFunction: 'var(--ease-standard)',
    ':hover:not(:disabled, [aria-disabled="true"])': {
      transform: 'translateY(calc(var(--spacing-1) / -2))',
    },
    ':active:not(:disabled, [aria-disabled="true"])': {
      transform: 'scale(0.98)',
    },
  },
};

const productImageCorners = {
  ':where([data-product-detail] *)': {
    borderRadius: 'var(--radius-page)',
  },
};

const workspaceSidebar = {
  backgroundColor: 'color-mix(in srgb, var(--color-background-body) 82%, black)',
  border: 'none',
  borderStartEndRadius: 'var(--radius-container)',
  borderEndEndRadius: 'var(--radius-container)',
};

const mobileInput = {base: {'--text-body-size': 'max(1rem, var(--font-size-base))'}};

export const colorModes = ['dark'] as const;

export const galleryGothicTheme = defineTheme({
  name: 'gallery-gothic',
  extends: gothicTheme,
  icons: gothicIconRegistry,
  typography: {
    body: {family: 'Figtree'},
    heading: {family: 'Figtree'},
    code: {family: 'ui-monospace'},
  },
  tokens: neutralTypography,
  components: {
    'app-shell-sidenav': {base: workspaceSidebar},
    'aspect-ratio': {
      base: {
        borderRadius: 'var(--radius-container)',
        ...productImageCorners,
        ':where([data-lead-photo])': {
          outline: 'var(--border-width) solid oklch(1 0 0 / 0.1)',
          outlineOffset: 'calc(-1 * var(--border-width))',
        },
      },
    },
    card: {
      'variant:transparent': {
        ':where([data-login-card])': {backgroundColor: workspaceSidebar.backgroundColor},
      },
    },
    'clickable-card': {
      base: {':hover': {boxShadow: 'var(--shadow-med)'}, ...productImageCorners},
    },
    dialog: {base: {':where([data-gallery-search])': {animationName: 'none'}}},
    'mobile-nav-drawer': {
      base: {':where([data-workspace-navigation] *)': workspaceSidebar},
    },
    text: neutralTheme.components?.text ?? {},
    'top-nav': {
      base: {maxWidth: '1200px', marginInline: 'auto', paddingInline: 'var(--spacing-6)'},
    },
  },
  adaptations: {
    rules: [
      {
        when: {width: {below: 'md'}},
        value: {components: {'command-palette-input': mobileInput, 'text-input': mobileInput}},
      },
      {
        when: {pointer: 'coarse'},
        value: {components: {'command-palette-input': mobileInput, 'text-input': mobileInput}},
      },
      {
        when: {pointer: 'fine', motion: 'no-preference'},
        value: {
          components: {
            button: controlMotion,
            tab: controlMotion,
            'clickable-card': {
              base: {
                transitionProperty: 'transform, box-shadow',
                transitionDuration: 'var(--duration-fast-max)',
                transitionTimingFunction: 'var(--ease-move)',
                ':hover': {transform: 'scale(1.025)'},
                ':active': {
                  transform: 'scale(1)',
                  boxShadow: 'var(--shadow-low)',
                  transitionDuration: 'var(--duration-fast-min)',
                },
              },
            },
          },
        },
      },
    ],
  },
});
