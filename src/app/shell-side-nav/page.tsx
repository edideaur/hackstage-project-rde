// Copyright (c) Meta Platforms, Inc. and affiliates.

'use client';

import {AppShell, type MobileNavConfig} from '@astryxdesign/core/AppShell';
import {Banner} from '@astryxdesign/core/Banner';
import {Divider} from '@astryxdesign/core/Divider';
import {useAnnounce} from '@astryxdesign/core/hooks';
import {Icon} from '@astryxdesign/core/Icon';
import {VStack} from '@astryxdesign/core/Layout';
import {MobileNav} from '@astryxdesign/core/MobileNav';
import {SideNav, SideNavHeading, SideNavItem, SideNavSection} from '@astryxdesign/core/SideNav';
import {useState, type ReactNode} from 'react';
import {useNavigate} from 'react-router';
import {authClient} from '../../../auth-client';
import {
  galleryCategories,
  galleryPath,
  signInUrl,
  workspacePath,
  type GalleryFilter,
} from '../../../gallery-navigation';

const collections = ['lifestyle', 'scene', 'home'] as const;
const signOutError = 'Couldn’t sign out. Try again.';

export default function ShellSideNav({
  filter,
  isProductPage,
  mobileNav,
  onSearch,
  children,
}: {
  filter: GalleryFilter;
  isProductPage: boolean;
  mobileNav: MobileNavConfig;
  onSearch: () => void;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const announce = useAnnounce();
  const [signOutFailed, setSignOutFailed] = useState(false);

  async function signOut() {
    setSignOutFailed(false);
    try {
      const {error} = await authClient.signOut();
      if (!error) {
        void navigate(signInUrl(workspacePath), {replace: true});
        return;
      }
    } catch {
      // Keep the workspace usable if the sign-out request cannot reach the server.
    }
    setSignOutFailed(true);
    announce(signOutError, 'assertive');
  }

  const heading = (
    <SideNavHeading
      heading="Everyday Gallery"
      subheading="Workspace"
      icon={<Icon icon="viewColumns" size="lg" />}
      headingHref={galleryPath('all', true)}
    />
  );
  const navigation = (
    <>
      <SideNavSection title="Workspace" isHeaderHidden>
        <SideNavItem
          label="All photos"
          icon="viewColumns"
          href={galleryPath('all', true)}
          isSelected={!isProductPage && filter === 'all'}
        />
        <SideNavItem label="Search photos" icon="search" onClick={onSearch} />
      </SideNavSection>
      <Divider />
      <SideNavSection title="Collections">
        {collections.map(category => (
          <SideNavItem
            key={category}
            label={galleryCategories[category]}
            icon="viewColumns"
            href={galleryPath(category, true)}
            isSelected={!isProductPage && filter === category}
          />
        ))}
      </SideNavSection>
    </>
  );
  const footer = (
    <SideNavSection title="Account" isHeaderHidden>
      <SideNavItem label="Public gallery" icon="externalLink" href={galleryPath('all')} />
      <SideNavItem label="Sign out" icon="arrowRight" onClick={() => void signOut()} />
    </SideNavSection>
  );

  return (
    <AppShell
      banner={signOutFailed && <Banner status="error" title={signOutError} />}
      mobileNav={{
        ...mobileNav,
        content: (
          <MobileNav
            label="Workspace navigation"
            side="start"
            header={heading}
            data-workspace-navigation="">
            <VStack minHeight="100%" vAlign="between">
              <VStack>{navigation}</VStack>
              {footer}
            </VStack>
          </MobileNav>
        ),
      }}
      sideNav={
        <SideNav
          aria-label="Workspace navigation"
          collapsible
          header={heading}
          footer={footer}>
          {navigation}
        </SideNav>
      }>
      {children}
    </AppShell>
  );
}
