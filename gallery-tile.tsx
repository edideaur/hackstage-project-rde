import {AspectRatio} from '@astryxdesign/core/AspectRatio';
import {ClickableCard} from '@astryxdesign/core/ClickableCard';
import type {GalleryImage} from './gallery-data';
import {productDetailPath, type GalleryFilter} from './gallery-navigation';

export default function GalleryTile({
  image,
  filter,
  inWorkspace,
  ratio = 3 / 2,
}: {
  image: GalleryImage;
  filter: GalleryFilter;
  inWorkspace: boolean;
  ratio?: number;
}) {
  return (
    <ClickableCard
      label={`View ${image.title}`}
      href={productDetailPath(image.slug, filter, inWorkspace)}
      padding={0}>
      <AspectRatio ratio={ratio} fit="cover">
        <img src={image.src} alt={image.alt} loading="lazy" decoding="async" />
      </AspectRatio>
    </ClickableCard>
  );
}
