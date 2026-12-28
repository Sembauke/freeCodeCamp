// The parts of @gatsbyjs/reach-router the client uses, on top of React Router.
import React from 'react';
import { useLocation as useRouterLocation } from 'react-router';

import { withPrefix } from './gatsby';

export function useLocation() {
  const location = useRouterLocation();
  const { pathname, search, hash, key } = location;
  const { href, origin, protocol, host, hostname, port } = window.location;
  return {
    pathname: withPrefix(pathname),
    search,
    hash,
    state: location.state as unknown,
    key,
    href,
    origin,
    protocol,
    host,
    hostname,
    port
  };
}

export const Location = ({
  children
}: {
  children: (props: {
    location: ReturnType<typeof useLocation>;
  }) => React.ReactNode;
}) => <>{children({ location: useLocation() })}</>;

type RouteElement = React.ReactElement<{ path?: string; default?: boolean }>;

export function Router({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const routes = React.Children.toArray(children) as RouteElement[];
  const trim = (path?: string) => path?.replace(/\/$/, '');
  return (
    routes.find(r => r.props.path && trim(r.props.path) === trim(pathname)) ??
    routes.find(r => r.props.default) ??
    null
  );
}
