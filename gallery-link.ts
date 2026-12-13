import {createElement, type ComponentPropsWithRef} from 'react';
import {Link} from 'react-router';
import {isWorkspacePath, productDetailPrefix, publicGalleryPath, signInPath} from './gallery-navigation';
import {getQuorumWorkspace, isAdminPath, isMemberPath} from './src/app/quorum/navigation';
import {radioPath} from './src/shared/radio';

type GalleryLinkProps = ComponentPropsWithRef<'a'> & {to?: string};

export default function GalleryLink({href, to, download, ...props}: GalleryLinkProps) {
  const destination = to ?? href;
  const pathname = destination?.split(/[?#]/, 1)[0] ?? '';
  const isAppRoute =
    pathname === '/' ||
    pathname === radioPath ||
    pathname === publicGalleryPath ||
    pathname === signInPath ||
    pathname.startsWith(productDetailPrefix) ||
    isWorkspacePath(pathname) ||
    isMemberPath(pathname) ||
    isAdminPath(pathname) ||
    getQuorumWorkspace(pathname) !== undefined;

  if (destination && isAppRoute && (download === undefined || download === false)) {
    return createElement(Link, {...props, to: destination});
  }

  return createElement('a', {...props, href: destination, download});
}
