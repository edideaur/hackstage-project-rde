import {useLayoutEffect} from 'react';
import {useLocation, useNavigationType} from 'react-router';

const scrollPositions = new Map<string, number>();
let displayedRoute: {key: string; pathname: string; shouldFocus: boolean} | undefined;

export function useRouteViewport(title: string, isLoading = false) {
  const {key, pathname} = useLocation();
  const navigationType = useNavigationType();

  useLayoutEffect(() => {
    document.title = title;
  }, [title]);

  useLayoutEffect(() => {
    const previous = displayedRoute;
    const newEntry = !previous || previous.key !== key;
    const route = newEntry
      ? {key, pathname, shouldFocus: previous !== undefined && previous.pathname !== pathname}
      : previous;
    displayedRoute = route;

    // AppShell can temporarily use a generated main ID when the shell changes.
    const main = document.querySelector<HTMLElement>('#root [role="main"]');
    if (!main || isLoading) return;

    const restoredScroll = navigationType === 'POP' || !newEntry ? scrollPositions.get(key) : undefined;
    if (restoredScroll !== undefined || route.shouldFocus) {
      main.scrollTop = restoredScroll ?? 0;
    }

    const saveScroll = () => scrollPositions.set(key, main.scrollTop);
    saveScroll();
    main.addEventListener('scroll', saveScroll, {passive: true});

    // Let a closing search dialog or drawer restore its opener first.
    const frame = route.shouldFocus
      ? requestAnimationFrame(() => {
          main.focus({preventScroll: true});
          route.shouldFocus = false;
        })
      : undefined;

    return () => {
      main.removeEventListener('scroll', saveScroll);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [key, pathname, navigationType, isLoading]);
}
