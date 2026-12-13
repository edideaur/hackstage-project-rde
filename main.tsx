import {reactErrorHandler} from './sentry/frontend';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import {InternationalizationProvider} from '@astryxdesign/core/i18n';
import {LinkProvider} from '@astryxdesign/core/Link';
import roRO from '@astryxdesign/core/locales/ro-RO.generated.js';
import {Theme} from '@astryxdesign/core/theme';
import {useLayoutEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter, useLocation} from 'react-router';
import {themes, defaultThemeSlug, themeModes} from './astryx-themes.js';
import GalleryApp from './gallery-app';
import GalleryLink from './gallery-link';
import {isWorkspacePath, signInDestination, signInPath} from './gallery-navigation';
import AdminApp from './src/app/admin/app';
import LoginCard from './src/app/login-card/page';
import MembersApp from './src/app/members/app';
import {htmlLang, readStoredLanguage} from './src/app/i18n/core';
import {installPwaHead, registerServiceWorker} from './src/app/pwa';
import ProxyConfirmPage from './src/app/proxy/confirm';
import QuorumLanding from './src/app/quorum/landing';
import {getQuorumWorkspace, isAdminPath, isMemberPath, proxyConfirmPath} from './src/app/quorum/navigation';
import QuorumWorkspacePage from './src/app/quorum/page';
import RadioPage from './src/app/radio/page';
import {radioPath} from './src/shared/radio';

const themeMode = themeModes[defaultThemeSlug];
const catalogs = {'ro-RO': roRO};

function AppRoutes() {
  const {pathname, search} = useLocation();
  const quorumWorkspace = getQuorumWorkspace(pathname);
  const destination = pathname === signInPath ? signInDestination(search) : undefined;
  const isGalleryLogin = destination !== undefined &&
    isWorkspacePath(new URL(destination, location.origin).pathname);
  const isQuorum = pathname === '/' || pathname === proxyConfirmPath || isMemberPath(pathname) || isAdminPath(pathname) ||
    quorumWorkspace !== undefined || (destination !== undefined && !isGalleryLogin);
  const inWorkspace = isWorkspacePath(pathname);

  useLayoutEffect(() => {
    // The member app owns its language (Romanian, English or Hungarian); other
    // workspaces keep their existing language.
    document.documentElement.lang = isMemberPath(pathname)
      ? htmlLang[readStoredLanguage()]
      : isQuorum ? 'ro' : 'en';
  }, [isQuorum, pathname]);

  let page;
  if (destination !== undefined) {
    page = <LoginCard key={destination} destination={destination} isGalleryLogin={isGalleryLogin} />;
  } else if (pathname === '/') {
    page = <QuorumLanding />;
  } else if (pathname === radioPath) {
    page = <RadioPage />;
  } else if (pathname === proxyConfirmPath) {
    page = <ProxyConfirmPage />;
  } else if (isAdminPath(pathname)) {
    page = <AdminApp key="admin" pathname={pathname} />;
  } else if (isMemberPath(pathname)) {
    page = <MembersApp key="members" pathname={pathname} />;
  } else if (quorumWorkspace) {
    page = <QuorumWorkspacePage key={quorumWorkspace} workspace={quorumWorkspace} />;
  } else {
    page = <GalleryApp key={inWorkspace ? 'workspace' : 'public'} inWorkspace={inWorkspace} />;
  }

  return (
    <InternationalizationProvider locale={isQuorum ? 'ro-RO' : 'en'} messages={catalogs}>
      {page}
    </InternationalizationProvider>
  );
}

installPwaHead();
registerServiceWorker();

createRoot(document.getElementById('root')!, {
  onUncaughtError: reactErrorHandler(),
  onCaughtError: reactErrorHandler(),
  onRecoverableError: reactErrorHandler(),
}).render(
  <BrowserRouter>
    <LinkProvider component={GalleryLink}>
      <Theme
        theme={themes[defaultThemeSlug]}
        mode={themeMode === 'dark' || themeMode === 'light' ? themeMode : 'system'}>
        <AppRoutes />
      </Theme>
    </LinkProvider>
  </BrowserRouter>,
);
