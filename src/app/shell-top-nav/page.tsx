// Copyright (c) Meta Platforms, Inc. and affiliates.

'use client';

import {AppShell, type MobileNavConfig} from '@astryxdesign/core/AppShell';
import {Button} from '@astryxdesign/core/Button';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {Kbd} from '@astryxdesign/core/Kbd';
import {HStack} from '@astryxdesign/core/Layout';
import {
  TopNav,
  TopNavHeading,
  TopNavItem,
  TopNavMenu,
  useTopNavRenderMode,
} from '@astryxdesign/core/TopNav';
import type {MouseEvent, ReactNode} from 'react';
import {useLocation, useNavigate} from 'react-router';
import {galleryCategories, galleryPath, signInUrl, workspacePath} from '../../../gallery-navigation';
import {QuorumLogo} from '../quorum/logo';

const collections = [
  {
    title: galleryCategories.lifestyle,
    description: 'Everyday moments and small details',
    href: galleryPath('lifestyle'),
  },
  {
    title: galleryCategories.scene,
    description: 'Landscapes, cityscapes, and coastlines',
    href: galleryPath('scene'),
  },
  {
    title: galleryCategories.home,
    description: 'Interiors and the spaces we live in',
    href: galleryPath('home'),
  },
];

function NavigationActions({onSearch}: {onSearch: () => void}) {
  const mode = useTopNavRenderMode();
  const searchIcon = <Icon icon="search" />;

  return (
    <HStack gap={1} vAlign="center">
      {mode === 'mobile-bar' ? (
        <IconButton label="Search photos" variant="ghost" icon={searchIcon} onClick={onSearch} />
      ) : (
        <Button
          label="Search photos"
          size="sm"
          icon={searchIcon}
          endContent={<Kbd keys="mod+k" />}
          onClick={onSearch}
        />
      )}
      <Button label="Sign in" size="sm" variant="ghost" href={signInUrl(workspacePath)} />
    </HStack>
  );
}

export default function ShellTopNav({
  isProductPage,
  mobileNav,
  onSearch,
  children,
}: {
  isProductPage: boolean;
  mobileNav: MobileNavConfig;
  onSearch: () => void;
  children: ReactNode;
}) {
  const {key} = useLocation();
  const navigate = useNavigate();

  function navigateCollection(event: MouseEvent<HTMLElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
      !(event.target instanceof Element)
    ) {
      return;
    }

    // Desktop TopNavMenu items render native anchors outside LinkProvider's adapter.
    const link = event.target.closest('a[role="menuitem"]');
    const href = link?.getAttribute('href');
    if (href && collections.some(collection => collection.href === href)) {
      event.preventDefault();
      void navigate(href);
    }
  }

  return (
    <AppShell
      mobileNav={mobileNav}
      onClickCapture={navigateCollection}
      topNav={
        <TopNav
          label="Main navigation"
          heading={
            <TopNavHeading
              heading="Everyday Gallery"
              headingHref={galleryPath('all')}
              logo={<QuorumLogo />}
            />
          }
          centerContent={
            <>
              <TopNavItem label="Gallery" href={galleryPath('all')} isSelected={!isProductPage} />
              <TopNavMenu key={key} label="Collections" items={collections} />
            </>
          }
          endContent={<NavigationActions onSearch={onSearch} />}
        />
      }>
      {children}
    </AppShell>
  );
}
