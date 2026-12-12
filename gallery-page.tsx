// Copyright (c) Meta Platforms, Inc. and affiliates.

'use client';

import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Center} from '@astryxdesign/core/Center';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {VStack} from '@astryxdesign/core/Layout';
import {Section} from '@astryxdesign/core/Section';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Tab, TabList} from '@astryxdesign/core/TabList';
import {Heading, Text} from '@astryxdesign/core/Text';
import type {GalleryRequest} from './gallery-hooks';
import {galleryCategories, type GalleryFilter} from './gallery-navigation';
import GalleryTile from './gallery-tile';
import {usePageEntrance} from './src/app/use-page-entrance';

const panelId = 'gallery-images';

export default function GalleryPage({
  request,
  filter,
  inWorkspace,
  onFilterChange,
}: {
  request: GalleryRequest;
  filter: GalleryFilter;
  inWorkspace: boolean;
  onFilterChange: (filter: GalleryFilter) => void;
}) {
  const {gallery, retry} = request;
  const pageRef = usePageEntrance();

  const images =
    gallery.status === 'ready'
      ? gallery.images.filter(
          image => filter === 'all' || image.category === filter,
        )
      : [];

  return (
    <Center axis="horizontal">
      <VStack
        ref={pageRef}
        gap={8}
        width="100%"
        maxWidth={1200}
        paddingInline={6}
        paddingBlock={8}>
        <Center axis="horizontal">
          <Section variant="transparent" width="100%" maxWidth={680} padding={0}>
            <VStack gap={4} hAlign="center">
              <VStack gap={2} hAlign="center">
                <Heading level={1} justify="center">
                  Make every day a little more delightful, one detail at a time.
                </Heading>
                <Text as="p" color="secondary" justify="center">
                  We believe the smallest details are the ones that matter most.
                  A little color, a thoughtful touch, a moment that catches your
                  eye and makes you pause; that&apos;s what turns an ordinary day
                  into something worth remembering.
                </Text>
              </VStack>

              <TabList
                role="tablist"
                aria-label="Gallery categories"
                value={filter}
                onChange={value => onFilterChange(value as GalleryFilter)}>
                {Object.entries(galleryCategories).map(([value, label]) => (
                  <Tab key={value} value={value} label={label} panelId={panelId} />
                ))}
              </TabList>
            </VStack>
          </Section>
        </Center>

        <VStack
          role="tabpanel"
          id={panelId}
          aria-label="Gallery images">
          {gallery.status === 'loading' && (
            <Center paddingBlock={6}>
              <Spinner label="Loading gallery…" />
            </Center>
          )}
          {gallery.status === 'error' && (
            <Banner
              status="error"
              title="Couldn’t load the gallery"
              endContent={<Button label="Try again" onClick={retry} />}
            />
          )}
          {gallery.status === 'ready' && images.length > 0 && (
            <Grid columns={{minWidth: 260, repeat: 'fit'}} gap={4}>
              {images.map(image => (
                <GalleryTile
                  key={image.slug}
                  image={image}
                  filter={filter}
                  inWorkspace={inWorkspace}
                />
              ))}
            </Grid>
          )}
          {gallery.status === 'ready' && images.length === 0 && (
            <EmptyState
              headingLevel={2}
              title={filter === 'all' ? 'No photos available' : `No photos in ${galleryCategories[filter]}`}
              description={filter === 'all' ? 'Try loading the gallery again.' : undefined}
              actions={filter === 'all'
                ? <Button label="Reload photos" onClick={retry} />
                : <Button label="Show all photos" onClick={() => onFilterChange('all')} />}
            />
          )}
        </VStack>
      </VStack>
    </Center>
  );
}
