// Copyright (c) Meta Platforms, Inc. and affiliates.

'use client';

import {AspectRatio} from '@astryxdesign/core/AspectRatio';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Center} from '@astryxdesign/core/Center';
import {Collapsible, CollapsibleGroup} from '@astryxdesign/core/Collapsible';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {MetadataList, MetadataListItem} from '@astryxdesign/core/MetadataList';
import {Spinner} from '@astryxdesign/core/Spinner';
import {Heading, Text} from '@astryxdesign/core/Text';
import type {GalleryImage} from './gallery-data';
import type {GalleryRequest} from './gallery-hooks';
import {galleryCategories, galleryPath, type GalleryFilter} from './gallery-navigation';
import GalleryTile from './gallery-tile';
import {usePageEntrance} from './src/app/use-page-entrance';

export default function ProductDetailPage({
  image,
  request,
  filter,
  inWorkspace,
}: {
  image: GalleryImage | undefined;
  request: GalleryRequest;
  filter: GalleryFilter;
  inWorkspace: boolean;
}) {
  const {gallery, retry} = request;
  const imageRatio = image ? image.width / image.height : 1;
  const contentRef = usePageEntrance(image?.slug ?? null);
  const recommendations = image && gallery.status === 'ready'
    ? gallery.images.filter(item => item.slug !== image.slug && item.category === image.category)
    : [];
  const backToGallery = galleryPath(filter, inWorkspace);

  return (
    <Center axis="horizontal">
      <VStack gap={4} width="100%" maxWidth={1200} padding={6}>
        {(gallery.status !== 'ready' || image) && (
          <VStack hAlign="start">
            <Link href={backToGallery}>Back to gallery</Link>
          </VStack>
        )}

        <VStack ref={contentRef} data-product-detail="">
          {gallery.status === 'loading' && (
            <Center paddingBlock={6}>
              <Spinner label="Loading photo…" />
            </Center>
          )}
          {gallery.status === 'error' && (
            <Banner
              status="error"
              title={<Heading level={1}>Couldn’t load the photo</Heading>}
              endContent={<Button label="Try again" onClick={retry} />}
            />
          )}
          {gallery.status === 'ready' && !image && (
            <EmptyState
              headingLevel={1}
              title="This photo isn’t in the gallery"
              description="The link may be out of date."
              actions={<Button label="Back to gallery" href={backToGallery} />}
            />
          )}
          {image && (
            <Grid
              columns={{minWidth: 320, max: 2, repeat: 'fit'}}
              gap={5}
              align="start">
              <VStack hAlign="center">
                <VStack width={`${Math.min(1, imageRatio / (4 / 5)) * 100}%`}>
                  <AspectRatio ratio={imageRatio} fit="cover" data-lead-photo="">
                    <img src={image.src} alt={image.alt} decoding="async" />
                  </AspectRatio>
                </VStack>
              </VStack>

              <VStack gap={5}>
                <VStack gap={2}>
                  <Text type="label" color="secondary">
                    {galleryCategories[image.category]}
                  </Text>
                  <Heading level={1} type="display-2">{image.title}</Heading>
                </VStack>
                <Text as="p" color="secondary">{image.alt}.</Text>
                <VStack gap={2}>
                  <Button
                    label="Open full-size image"
                    variant="primary"
                    size="lg"
                    href={image.src}
                    target="_blank"
                    rel="noopener"
                  />
                  <Center axis="horizontal">
                    <Link href={image.src} download={`${image.slug}.png`}>
                      Download PNG
                    </Link>
                  </Center>
                </VStack>
                <CollapsibleGroup type="multiple" defaultValue={['details']} hasDividers>
                  <Collapsible value="details" trigger={<Heading level={2}>Image details</Heading>}>
                    <MetadataList>
                      <MetadataListItem label="Dimensions">
                        {image.width} × {image.height} px
                      </MetadataListItem>
                      <MetadataListItem label="Format">PNG</MetadataListItem>
                    </MetadataList>
                  </Collapsible>
                  <Collapsible value="collection" trigger={<Heading level={2}>Collection</Heading>}>
                    <Link href={galleryPath(image.category, inWorkspace)}>
                      Browse {galleryCategories[image.category]} photos
                    </Link>
                  </Collapsible>
                </CollapsibleGroup>
              </VStack>
              {recommendations.length > 0 && (
                <VStack gap={3} width="100%">
                  <Heading level={2}>
                    More in {galleryCategories[image.category]}
                  </Heading>
                  <Grid columns={3} gap={2}>
                    {recommendations.map(item => (
                      <GalleryTile
                        key={item.slug}
                        image={item}
                        filter={filter}
                        inWorkspace={inWorkspace}
                        ratio={1}
                      />
                    ))}
                  </Grid>
                </VStack>
              )}
            </Grid>
          )}
        </VStack>
      </VStack>
    </Center>
  );
}
