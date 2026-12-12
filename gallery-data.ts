import sceneLandscape from './public/template-assets/moody-scene-horizontal-1.png' with {type: 'file'};
import lifestylePortrait from './public/template-assets/moody-lifestyle-vertical-1.png' with {type: 'file'};
import homeInterior from './public/template-assets/moody-home-vertical-1.png' with {type: 'file'};
import sceneVista from './public/template-assets/moody-scene-horizontal-2.png' with {type: 'file'};
import lifestyleScene from './public/template-assets/moody-lifestyle-vertical-2.png' with {type: 'file'};
import lifestyleLandscape from './public/template-assets/moody-lifestyle-horizontal-1.png' with {type: 'file'};
import scenePortrait from './public/template-assets/moody-scene-vertical-1.png' with {type: 'file'};
import homePortrait from './public/template-assets/moody-home-vertical-2.png' with {type: 'file'};
import homeLandscape from './public/template-assets/moody-home-horizontal-1.png' with {type: 'file'};
import sceneVertical from './public/template-assets/moody-scene-vertical-2.png' with {type: 'file'};

export interface GalleryImage {
  slug: string;
  title: string;
  src: string;
  alt: string;
  category: 'lifestyle' | 'scene' | 'home';
  width: number;
  height: number;
}

export const galleryAssets: Array<GalleryImage & {file: string}> = [
  {
    slug: 'alpine-night',
    title: 'Alpine Night',
    src: '/template-assets/moody-scene-horizontal-1.png',
    file: sceneLandscape,
    alt: 'Snow-covered mountain peaks beneath a starry sky',
    category: 'scene',
    width: 900,
    height: 569,
  },
  {
    slug: 'night-ride',
    title: 'Night Ride',
    src: '/template-assets/moody-lifestyle-vertical-1.png',
    file: lifestylePortrait,
    alt: 'Cyclist passing a brightly lit storefront at night',
    category: 'lifestyle',
    width: 600,
    height: 900,
  },
  {
    slug: 'lamplight',
    title: 'Lamplight',
    src: '/template-assets/moody-home-vertical-1.png',
    file: homeInterior,
    alt: 'A green living room with a pendant lamp and a dark sofa',
    category: 'home',
    width: 600,
    height: 900,
  },
  {
    slug: 'canyon-light',
    title: 'Canyon Light',
    src: '/template-assets/moody-scene-horizontal-2.png',
    file: sceneVista,
    alt: 'Low sun lighting rocky spires above a misty valley',
    category: 'scene',
    width: 900,
    height: 674,
  },
  {
    slug: 'city-crossing',
    title: 'City Crossing',
    src: '/template-assets/moody-lifestyle-vertical-2.png',
    file: lifestyleScene,
    alt: 'A person crossing a street with blurred storefronts behind them',
    category: 'lifestyle',
    width: 600,
    height: 900,
  },
  {
    slug: 'autumn-still-life',
    title: 'Autumn Still Life',
    src: '/template-assets/moody-lifestyle-horizontal-1.png',
    file: lifestyleLandscape,
    alt: 'Dried flowers and small pumpkins on a sunlit table',
    category: 'lifestyle',
    width: 900,
    height: 600,
  },
  {
    slug: 'riverside-town',
    title: 'Riverside Town',
    src: '/template-assets/moody-scene-vertical-1.png',
    file: scenePortrait,
    alt: 'Historic buildings between a river and a mountain slope',
    category: 'scene',
    width: 600,
    height: 900,
  },
  {
    slug: 'window-light',
    title: 'Window Light',
    src: '/template-assets/moody-home-vertical-2.png',
    file: homePortrait,
    alt: 'Plants and wall art beside a sunlit dining-room window',
    category: 'home',
    width: 600,
    height: 900,
  },
  {
    slug: 'green-parlor',
    title: 'Green Parlor',
    src: '/template-assets/moody-home-horizontal-1.png',
    file: homeLandscape,
    alt: 'A brown leather sofa against a green wall lined with prints',
    category: 'home',
    width: 900,
    height: 695,
  },
  {
    slug: 'turquoise-coast',
    title: 'Turquoise Coast',
    src: '/template-assets/moody-scene-vertical-2.png',
    file: sceneVertical,
    alt: 'Turquoise waves rolling toward a beach and seaside town',
    category: 'scene',
    width: 600,
    height: 900,
  },
];
