// The parts of Gatsby the client uses, on top of React Router. Components keep
// importing them from 'gatsby'.
import React from 'react';
import {
  Link as RouterLink,
  type LinkProps,
  type createBrowserRouter
} from 'react-router';

import { baseUrl } from '../base-url';
import { readShared } from '../load-data';

type Router = ReturnType<typeof createBrowserRouter>;

const prefix = baseUrl.replace(/\/$/, '');
let router: Router;

export const setRouter = (value: Router) => {
  router = value;
};

export const withPrefix = (path: string) => `${prefix}${path}`;

let pending: { to: string; done: Promise<void> } | undefined;

export function navigate(
  to: string | number,
  options: { replace?: boolean; state?: unknown } = {}
) {
  if (typeof to === 'number') return router.navigate(to);
  if (/^https?:/.test(to)) {
    window.location.assign(to);
    return Promise.resolve();
  }
  // Some components redirect while they render, so this can be called again
  // before the first call has finished. Starting over each time would never end.
  if (pending?.to !== to) {
    const done = Promise.resolve()
      .then(() => router.navigate(to, options))
      .finally(() => {
        if (pending?.done === done) pending = undefined;
      });
    pending = { to, done };
  }
  return pending.done;
}

export const Link = React.forwardRef<
  HTMLAnchorElement,
  LinkProps & { to: string }
>(function Link({ to, onMouseEnter, ...rest }, ref) {
  return (
    <RouterLink
      ref={ref}
      to={to}
      onMouseEnter={event => {
        onMouseEnter?.(event);
        window.___loader.hovering(to);
      }}
      {...rest}
    />
  );
});

// vite.config.ts replaces every graphql`...` with the name of its query.
export const useStaticQuery = (queryName: string) => readShared(queryName);
export const graphql = () => {
  throw Error('graphql should have been removed by vite.config.ts');
};
