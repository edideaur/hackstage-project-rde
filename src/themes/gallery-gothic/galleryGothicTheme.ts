import {defineTheme} from '@astryxdesign/core/theme';
import {gothicIconRegistry, gothicTheme} from '@astryxdesign/theme-gothic/built';
import {neutralTheme} from '@astryxdesign/theme-neutral/built';

const neutralTypography = Object.fromEntries(
  Object.entries(neutralTheme.tokens).filter(
    ([token]) => token.startsWith('--font-') || token.startsWith('--text-'),
  ),
);

const controlPress = {
  base: {
    transitionProperty: 'transform, color, background-color',
    transitionDuration: 'var(--duration-medium-min), var(--duration-fast), var(--duration-fast)',
    transitionTimingFunction: 'var(--ease-move)',
    ':active:not(:disabled, [aria-disabled="true"])': {
      transform: 'scale(0.98)',
      transitionDuration: 'var(--duration-fast-min)',
    },
  },
};

const controlHover = {
  base: {
    ':hover:not(:active, :disabled, [aria-disabled="true"])': {
      transform: 'translateY(calc(var(--spacing-1) / -2))',
    },
  },
};

const rowMotion = {
  base: {
    transitionProperty: 'background-color, color',
    transitionDuration: 'var(--duration-fast-max)',
    transitionTimingFunction: 'var(--ease-standard)',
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
          '--text-display-1-size': 'clamp(2.25rem, 5vw, 3.5rem)',
          '--text-display-1-leading': '1.08',
          '--size-element-lg': 'var(--spacing-11)',
          '--size-element-sm': 'var(--spacing-8)',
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
      'size:lg': {[landing]: {paddingInline: 'var(--spacing-5)'}},
    },
    card: {
      'variant:transparent': {
        ':where([data-login-card])': {backgroundColor: workspaceSidebar.backgroundColor},
      },
    },
    'clickable-card': {
      base: {
        ':hover:where(:not([data-quorum-landing] *))': {boxShadow: 'var(--shadow-med)'},
        ...productImageCorners,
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
        [landing]: {minHeight: 'calc(2 * var(--spacing-8))'},
      },
    },
  },
  adaptations: {
    rules: [
      {
        when: {width: {below: 'sm'}},
        value: {
          components: {
            'top-nav': {base: {[landing]: {paddingInline: 'var(--spacing-3)'}}},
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
        when: {motion: 'no-preference'},
        value: {components: {button: controlPress, tab: controlPress}},
      },
      {
        when: {pointer: 'fine', motion: 'no-preference'},
        value: {
          components: {
            button: controlHover,
            tab: controlHover,
            'side-nav-item': rowMotion,
            'list-item': rowMotion,
            icon: {
              base: {
                ':where(.quorum-arrow)': {
                  transition: 'transform var(--duration-medium) var(--ease-move)',
                },
                ':where(:is(.astryx-button, .astryx-clickable-card):is(:hover, :focus-visible, :has(:focus-visible)) .quorum-arrow)': {
                  transform: 'translateY(calc(var(--spacing-1) * -1))',
                },
                ':where(.astryx-side-nav-item > *)': {
                  transition: 'scale var(--duration-medium-min) var(--ease-move)',
                },
                ':where(.astryx-side-nav-item:not([aria-disabled="true"]):is(:hover, :focus-visible) > *)': {
                  scale: '1.075',
                },
                ':where(.astryx-side-nav-item:not([aria-disabled="true"]):active > *)': {
                  scale: '0.94',
                  transitionDuration: 'var(--duration-fast-min)',
                },
              },
            },
            'clickable-card': {
              base: {
                transitionProperty: 'transform, box-shadow, background-color, border-color',
                transitionDuration: 'var(--duration-medium)',
                transitionTimingFunction: 'var(--ease-move)',
                ':hover:where([data-quorum-landing] *)': {
                  transform: 'translateY(calc(var(--spacing-1) * -1))',
                },
                ':hover:where(:not([data-quorum-landing] *))': {transform: 'scale(1.012)'},
                ':active': {
                  transform: 'scale(0.995)',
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
