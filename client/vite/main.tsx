import './globals';
import './styles';
import './monaco-workers';

import { Elements } from '@stripe/react-stripe-js';
import cookies from 'browser-cookies';
import React, { Suspense, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { Provider } from 'react-redux';
import {
  createBrowserRouter,
  RouterProvider,
  ScrollRestoration,
  useLocation as useRouterLocation,
  useMatches,
  useNavigate,
  useNavigation
} from 'react-router';

import i18n from '../i18n/config';
import AppMountNotifier from '../src/components/app-mount-notifier';
import GrowthBookProvider from '../src/components/growth-book/growth-book-wrapper';
import { Loader } from '../src/components/helpers';
import { createStore } from '../src/redux/create-store';
import { stripe } from '../src/utils/stripe';
import layoutSelector from '../utils/gatsby/layout-selector';
import { baseUrl } from './base-url';
import { type LoadedPage, preload, routes } from './routes';
import { navigate, setRouter } from './shims/gatsby';
import { useLocation } from './shims/reach-router';

const store = createStore();

// Course pages get a slash at the end, which is not a move to another page.
const withoutSlash = (pathname: string) => pathname.replace(/\/$/, '');

function CurrentPage() {
  const matches = useMatches();
  const { params, loaderData } = matches[matches.length - 1];
  const { Component, path, data, pageContext, canonicalPath } =
    loaderData as LoadedPage;
  const location = useLocation();
  const routerLocation = useRouterLocation();
  const routerNavigate = useNavigate();
  const focusWrapper = useRef<HTMLDivElement>(null);
  const isFirstPage = useRef(true);
  const page = withoutSlash(location.pathname);

  useEffect(() => {
    if (!canonicalPath || canonicalPath === routerLocation.pathname) return;
    const { search, hash } = routerLocation;
    const state = routerLocation.state as unknown;
    void routerNavigate(
      { pathname: canonicalPath, search, hash },
      { replace: true, state, preventScrollReset: true }
    );
  }, [canonicalPath, routerLocation, routerNavigate]);

  useEffect(() => {
    store.dispatch({ type: 'app.routeUpdated' });
    if (isFirstPage.current) {
      isFirstPage.current = false;
      return;
    }
    // Start keyboard and screen reader users at the top of the new page,
    // unless the page has already placed the focus somewhere.
    if (!focusWrapper.current?.contains(document.activeElement)) {
      focusWrapper.current?.focus({ preventScroll: true });
    }
  }, [page]);

  const props = { location, params, path, data, pageContext, navigate };
  return (
    <div
      id='gatsby-focus-wrapper'
      ref={focusWrapper}
      style={{ outline: 'none' }}
      tabIndex={-1}
    >
      {layoutSelector({
        element: <Component key={path} {...props} />,
        props: props as unknown as Parameters<typeof layoutSelector>[0]['props']
      })}
      <RouteAnnouncer />
      <ScrollRestoration />
    </div>
  );
}

function RouteAnnouncer() {
  const { state } = useNavigation();
  const page = withoutSlash(useLocation().pathname);
  const [message, setMessage] = React.useState('');
  const announced = useRef(page);
  useEffect(() => {
    if (state !== 'idle' || announced.current === page) return;
    // The title is set just after the page renders.
    const timer = setTimeout(() => {
      announced.current = page;
      const heading = document.querySelector('#gatsby-focus-wrapper h1');
      setMessage(
        `Navigated to ${heading?.textContent || document.title || page}`
      );
    }, 100);
    return () => clearTimeout(timer);
  }, [page, state]);
  return (
    <div
      id='gatsby-announcer'
      aria-live='assertive'
      aria-atomic='true'
      className='sr-only'
    >
      {message}
    </div>
  );
}

const router = createBrowserRouter(
  [
    {
      element: (
        <Suspense fallback={<Loader fullScreen={true} />}>
          <CurrentPage />
        </Suspense>
      ),
      hydrateFallbackElement: <Loader fullScreen={true} />,
      children: routes
    }
  ],
  { basename: baseUrl }
);

setRouter(router);
window.___loader = { enqueue: () => undefined, hovering: preload };
cookies.erase('csrf_token');

const render = () =>
  createRoot(document.getElementById('___gatsby')!).render(
    <Provider store={store}>
      <I18nextProvider i18n={i18n}>
        <GrowthBookProvider>
          <AppMountNotifier>
            <Elements stripe={stripe}>
              <RouterProvider router={router} />
            </Elements>
          </AppMountNotifier>
        </GrowthBookProvider>
      </I18nextProvider>
    </Provider>
  );

// Leave the prebuilt HTML on screen until the first page has loaded.
if (router.state.initialized) render();
else {
  const unsubscribe = router.subscribe(({ initialized }) => {
    if (!initialized) return;
    unsubscribe();
    render();
  });
}
