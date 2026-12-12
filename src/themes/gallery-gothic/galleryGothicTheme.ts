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

const landing = ':where([data-quorum-landing] *)';
const landingText = {
  '--color-text-primary': 'oklch(0.98 0.006 275)',
  '--color-text-secondary': 'oklch(0.745 0.021 275)',
};
const landingButton = {
  borderRadius: 'var(--radius-full)',
  paddingInline: 'var(--spacing-5)',
  fontWeight: 'var(--font-weight-semibold)',
  cursor: 'pointer',
};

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
    'app-shell': {
      'variant:elevated': {
        ':where([data-quorum-landing])': {
          ...landingText,
          '--color-background-body': 'oklch(0.152 0.012 275)',
          '--color-background-surface': 'var(--color-background-body)',
          '--color-background-card': 'oklch(0.198 0.015 275)',
          '--color-quorum-start': 'oklch(0.82 0.102 263)',
          '--color-quorum-end': 'oklch(0.79 0.135 308)',
          '--color-accent': 'var(--color-quorum-start)',
          '--color-on-accent': 'var(--color-background-body)',
          '--text-display-1-size': 'clamp(min(2.5rem, 11.5vw), 5.6vw, 4.75rem)',
          '--text-display-1-leading': '1.04',
          '--text-heading-2-size': 'var(--font-size-2xl)',
          '--size-element-lg': 'var(--spacing-12)',
          '--size-element-sm': 'var(--spacing-9)',
        },
      },
    },
    'app-shell-header': {base: {[landing]: {borderBottom: 'var(--border-width) solid var(--color-border)'}}},
    'layout-content': {
      base: {
        [landing]: {
          backgroundImage: `radial-gradient(ellipse 32rem 21rem at calc(50% - 6rem) 10rem,
            color-mix(in srgb, var(--color-quorum-start) 13%, transparent), transparent),
            radial-gradient(ellipse 30rem 20rem at calc(50% + 7rem) 11rem,
            color-mix(in srgb, var(--color-quorum-end) 12%, transparent), transparent)`,
          backgroundAttachment: 'local',
        },
      },
    },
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
    button: {
      'variant:primary': {[landing]: landingButton},
      'variant:secondary': {
        [landing]: {
          ...landingButton,
          backgroundColor: 'var(--color-overlay-hover)',
          border: 'var(--border-width) solid var(--color-neutral)',
        },
      },
      'size:lg': {[landing]: {fontSize: 'var(--font-size-lg)', paddingInline: 'var(--spacing-6)'}},
    },
    card: {
      'variant:transparent': {
        ':where([data-login-card])': {backgroundColor: workspaceSidebar.backgroundColor},
      },
    },
    'clickable-card': {
      base: {':hover': {boxShadow: 'var(--shadow-med)'}, ...productImageCorners},
      'variant:default': {
        [landing]: {
          borderRadius: 'var(--radius-page)',
          ...landingText,
          '--color-border-emphasized': 'var(--color-quorum-start)',
        },
      },
    },
    dialog: {base: {':where([data-gallery-search])': {animationName: 'none'}}},
    'mobile-nav-drawer': {
      base: {':where([data-workspace-navigation] *)': workspaceSidebar},
    },
    text: neutralTheme.components?.text ?? {},
    'top-nav': {
      base: {
        maxWidth: '1200px', marginInline: 'auto', paddingInline: 'var(--spacing-6)',
        [landing]: {minHeight: 'clamp(4rem, 8svh, 5rem)'},
      },
    },
    'top-nav-heading': {
      base: {[landing]: {'--text-large-size': 'var(--font-size-2xl)', letterSpacing: '-0.045em'}},
    },
  },
  adaptations: {
    rules: [
      {
        when: {width: {below: 'sm'}},
        value: {
          components: {
            'top-nav': {base: {[landing]: {paddingInline: 'var(--spacing-3)'}}},
            'top-nav-heading': {base: {[landing]: {'--text-large-size': 'var(--font-size-xl)'}}},
            button: {'size:sm': {[landing]: {paddingInline: 'var(--spacing-3)'}}},
          },
        },
      },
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
