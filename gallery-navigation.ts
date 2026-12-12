import {getQuorumWorkspace, isAdminPath, labelsPath} from './src/app/quorum/navigation';

export const galleryCategories = {
  all: 'All',
  lifestyle: 'Lifestyle',
  scene: 'Scenery',
  home: 'Home',
} as const;

export type GalleryFilter = keyof typeof galleryCategories;

export const productDetailPrefix = '/products/';
export const publicGalleryPath = '/gallery';
export const workspacePath = '/app';
export const signInPath = '/login';

export function isWorkspacePath(pathname: string) {
  return pathname === workspacePath || pathname.startsWith(`${workspacePath}/`);
}

export function signInUrl(next: string) {
  return `${signInPath}?${new URLSearchParams({next})}`;
}

export function signInDestination(search: string) {
  const next = new URLSearchParams(search).get('next');
  if (!next?.startsWith('/') || !URL.canParse(next, location.origin)) {
    return labelsPath;
  }

  const url = new URL(next, location.origin);
  return url.origin === location.origin && (
    isWorkspacePath(url.pathname) || getQuorumWorkspace(url.pathname) === 'labels' ||
    isAdminPath(url.pathname)
  )
    ? `${url.pathname}${url.search}${url.hash}`
    : labelsPath;
}

export function readGalleryFilter(search: string): GalleryFilter {
  const category = new URLSearchParams(search).get('category');
  return category && Object.hasOwn(galleryCategories, category)
    ? (category as GalleryFilter)
    : 'all';
}

function categoryQuery(filter: GalleryFilter) {
  return filter === 'all' ? '' : `?category=${filter}`;
}

export function galleryPath(filter: GalleryFilter, inWorkspace = false) {
  return `${inWorkspace ? workspacePath : publicGalleryPath}${categoryQuery(filter)}`;
}

export function productDetailPath(
  slug: string,
  filter: GalleryFilter = 'all',
  inWorkspace = false,
) {
  const prefix = inWorkspace ? workspacePath : '';
  return `${prefix}${productDetailPrefix}${slug}${categoryQuery(filter)}`;
}
