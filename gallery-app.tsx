import {AppShell} from '@astryxdesign/core/AppShell';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Center} from '@astryxdesign/core/Center';
import {
  CommandPalette,
  CommandPaletteFooter,
  CommandPaletteInput,
} from '@astryxdesign/core/CommandPalette';
import {useHotkeys} from '@astryxdesign/core/hooks';
import {Kbd} from '@astryxdesign/core/Kbd';
import {HStack} from '@astryxdesign/core/Layout';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Heading} from '@astryxdesign/core/Text';
import {createStaticSource} from '@astryxdesign/core/Typeahead';
import {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Navigate, useLocation, useNavigate, useNavigationType} from 'react-router';
import {useGallery} from './gallery-hooks';
import {
  galleryCategories,
  galleryPath,
  productDetailPath,
  productDetailPrefix,
  readGalleryFilter,
  signInUrl,
  workspacePath,
  type GalleryFilter,
} from './gallery-navigation';
import GalleryPage from './gallery-page';
import {useRouteViewport} from './gallery-route-viewport';
import ProductDetailPage from './product-detail-page';
import ShellSideNav from './src/app/shell-side-nav/page';
import ShellTopNav from './src/app/shell-top-nav/page';

const emptySearchMessages = {
  loading: 'Photos are loading…',
  error: 'Couldn’t load photos',
  ready: 'No matching photos. Try a different title, subject, or collection.',
};

export default function GalleryApp({inWorkspace}: {inWorkspace: boolean}) {
  const request = useGallery(inWorkspace);
  const {gallery, retry} = request;
  const {pathname, search, hash, key} = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const filter = readGalleryFilter(search);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchReturnTarget = useRef<HTMLButtonElement>(null);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const galleryRoute = inWorkspace
    ? pathname.slice(workspacePath.length)
    : pathname;
  const productSlug = galleryRoute.startsWith(productDetailPrefix)
    ? galleryRoute.slice(productDetailPrefix.length)
    : null;
  const photo = gallery.status === 'ready'
    ? gallery.images.find(image => image.slug === productSlug)
    : undefined;
  const pageTitle = photo?.title ?? (
    gallery.status === 'ready' && productSlug !== null ? 'Photo not found' : undefined
  );
  useRouteViewport(
    pageTitle ? `${pageTitle} · Everyday Gallery` : 'Everyday Gallery',
    gallery.status === 'loading',
  );

  const searchSource = useMemo(() => {
    const items = gallery.status === 'ready'
      ? gallery.images.map(image => ({
          id: image.slug,
          label: image.title,
          auxiliaryData: {
            group: galleryCategories[image.category],
            description: image.alt,
          },
        }))
      : [];

    return createStaticSource(items, {
      keywords: item => [item.auxiliaryData.group, item.auxiliaryData.description],
    });
  }, [gallery]);

  useLayoutEffect(() => {
    setIsMobileNavOpen(false);
    if (navigationType === 'POP') setIsSearchOpen(false);
  }, [key, navigationType]);

  function openSearch() {
    const drawer = isMobileNavOpen ? document.activeElement?.closest('dialog[open]') : null;
    // The drawer's search button is hidden when it hands off to the palette.
    searchReturnTarget.current = drawer?.id
      ? document.querySelector(`button[aria-controls="${CSS.escape(drawer.id)}"]`)
      : null;
    setIsMobileNavOpen(false);
    setIsSearchOpen(true);
  }

  function changeSearchOpen(open: boolean) {
    setIsSearchOpen(open);
    if (!open && searchReturnTarget.current) {
      const target = searchReturnTarget.current;
      searchReturnTarget.current = null;
      requestAnimationFrame(() => target.focus({preventScroll: true}));
    }
  }

  function changeFilter(nextFilter: GalleryFilter) {
    void navigate(galleryPath(nextFilter, inWorkspace), {replace: true});
  }

  const waitingForWorkspace = inWorkspace && gallery.status !== 'ready';
  useHotkeys([{
    keys: 'mod+k',
    onPress: openSearch,
    isDisabled: isSearchOpen || waitingForWorkspace,
  }]);

  if (gallery.status === 'unauthenticated') {
    return <Navigate to={signInUrl(`${pathname}${search}${hash}`)} replace />;
  }

  if (waitingForWorkspace) {
    return (
      <AppShell>
        {gallery.status === 'loading' ? (
          <Center padding={6}>
            <Spinner label="Loading workspace…" />
          </Center>
        ) : (
          <Center padding={6}>
            <Banner
              status="error"
              title={<Heading level={1}>Couldn’t load the workspace</Heading>}
              endContent={<Button label="Try again" onClick={retry} />}
            />
          </Center>
        )}
      </AppShell>
    );
  }

  const content = (
    <>
      {productSlug !== null ? (
        <ProductDetailPage
          key={productSlug}
          image={photo}
          request={request}
          filter={filter}
          inWorkspace={inWorkspace}
        />
      ) : (
        <GalleryPage
          request={request}
          filter={filter}
          inWorkspace={inWorkspace}
          onFilterChange={changeFilter}
        />
      )}
      <CommandPalette
        data-gallery-search=""
        label="Search the gallery"
        isOpen={isSearchOpen}
        onOpenChange={changeSearchOpen}
        maxHeight="min(30rem, calc(100dvh - 2 * var(--spacing-4)))"
        input={
          <CommandPaletteInput
            ref={searchInput}
            label="Search photos"
            placeholder="Title, subject, or collection"
          />
        }
        footer={
          <CommandPaletteFooter>
            <HStack width="100%" gap={2} hAlign="between" vAlign="center">
              {gallery.status === 'error' ? (
                <Button
                  label="Try again"
                  size="sm"
                  onClick={() => {
                    searchInput.current?.focus();
                    retry();
                  }}
                />
              ) : (
                <HStack gap={1} vAlign="center">
                  <Kbd keys="up" />
                  <Kbd keys="down" />
                  <Kbd keys="enter" />
                </HStack>
              )}
              <Button label="Close search" size="sm" onClick={() => changeSearchOpen(false)} />
            </HStack>
          </CommandPaletteFooter>
        }
        searchSource={searchSource}
        emptyBootstrapText={gallery.status === 'ready'
          ? 'No photos to search. Close search to return to the gallery.'
          : emptySearchMessages[gallery.status]}
        emptySearchText={emptySearchMessages[gallery.status]}
        onValueChange={slug => {
          if (slug !== productSlug) searchReturnTarget.current = null;
          void navigate(productDetailPath(slug, filter, inWorkspace));
        }}
      />
    </>
  );
  const mobileNav = {isOpen: isMobileNavOpen, onOpenChange: setIsMobileNavOpen};

  return inWorkspace ? (
    <ShellSideNav
      filter={filter}
      isProductPage={productSlug !== null}
      mobileNav={mobileNav}
      onSearch={openSearch}>
      {content}
    </ShellSideNav>
  ) : (
    <ShellTopNav
      isProductPage={productSlug !== null}
      mobileNav={mobileNav}
      onSearch={openSearch}>
      {content}
    </ShellTopNav>
  );
}
