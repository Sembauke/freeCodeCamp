import type { ComponentType } from 'react';
import { type LoaderFunctionArgs, type RouteObject } from 'react-router';

import NotFound from '../src/pages/404';
import { isMathJaxAllowed, mathJaxSrc } from '../src/utils/math-jax';
import { loadPage, loadShared, readShared } from './load-data';

type PageModule = { default: ComponentType<Record<string, unknown>> };

export interface LoadedPage {
  Component: ComponentType<Record<string, unknown>>;
  // Pages with the same path keep their state when the address changes.
  path: string;
  data?: Record<string, unknown>;
  pageContext?: Record<string, unknown>;
  // Course pages end with a slash and lessons don't. Components rely on this.
  canonicalPath?: string;
}

const pageModules = import.meta.glob<PageModule>([
  '../src/pages/**/*.tsx',
  '!../src/pages/404.tsx',
  '!**/*.test.tsx'
]);
const templateModules = import.meta.glob<PageModule>([
  '../src/templates/Challenges/**/show.tsx',
  '../src/templates/Introduction/super-block-intro.tsx'
]);

// Shared data used by individual pages in src/pages.
const sharedData: Record<string, string[]> = {
  '/': ['SEO'],
  '/learn': ['XpChallengeNodes', 'LearnPageQuery'],
  '/learn/daily-coding-challenge/*': [
    'GetAllCurriculumData',
    'XpChallengeNodes'
  ],
  '/:maybeUser': ['challengeNodes']
};

const getTemplate = (name: string) =>
  templateModules[`../src/templates/${name}.tsx`] ??
  templateModules[`../src/templates/Challenges/${name}.tsx`];

const notFound = (pathname: string): LoadedPage => ({
  Component: NotFound as LoadedPage['Component'],
  path: pathname
});

// Pages with formulas need MathJax to be there before they appear.
let mathJax: Promise<void> | undefined;
function loadMathJax() {
  mathJax ??= new Promise(resolve => {
    const script = document.createElement('script');
    script.id = 'mathjax';
    script.src = mathJaxSrc;
    script.onload = script.onerror = () => resolve();
    document.body.append(script);
  });
  return mathJax;
}

async function loadTemplatePage(pathname: string): Promise<LoadedPage> {
  const page = await loadPage(pathname);
  if (!page) return notFound(pathname);
  const [module] = await Promise.all([
    getTemplate(page.template)(),
    isMathJaxAllowed(pathname) && loadMathJax(),
    ...page.shared.map(loadShared)
  ]);
  return {
    Component: module.default,
    path: pathname,
    canonicalPath: page.template.startsWith('Introduction/')
      ? `${pathname}/`
      : pathname,
    data: page.data,
    pageContext: page.pageContext
  };
}

// Same rules as Gatsby: index, [param] and [...].
const toRoutePath = (file: string) =>
  file
    .replace('../src/pages', '')
    .replace(/\.tsx$/, '')
    .replace(/\/index$/, '')
    .replace('[...]', '*')
    .replace(/\[(\w+)\]/g, ':$1') || '/';

const pageRoutes: RouteObject[] = Object.entries(pageModules).map(
  ([file, load]) => {
    const path = toRoutePath(file);
    return {
      path,
      loader: async ({ request }): Promise<LoadedPage> => {
        const shared = sharedData[path] ?? [];
        const [module] = await Promise.all([load(), ...shared.map(loadShared)]);
        return {
          Component: module.default,
          path:
            path.includes(':') || path.includes('*')
              ? path
              : new URL(request.url).pathname,
          data:
            path === '/learn'
              ? (readShared('LearnPageQuery') as LoadedPage['data'])
              : undefined
        };
      }
    };
  }
);

const templateLoader = ({ params }: LoaderFunctionArgs) =>
  loadTemplatePage(`/learn/${params['*']!.replace(/\/$/, '')}`);

// main.tsx renders the page itself, so routes only have to load it.
const Component = () => null;

const allRoutes: RouteObject[] = [
  ...pageRoutes,
  // Course names can contain slashes, such as 2022/responsive-web-design.
  { path: '/learn/*', loader: templateLoader },
  {
    path: '*',
    loader: ({ request }) => notFound(new URL(request.url).pathname)
  }
];

export const routes = allRoutes.map(
  route => ({ ...route, Component }) as RouteObject
);

/** Fetches a page early, for example when someone points at a link. */
export function preload(to: string | null) {
  const pathname = to?.split(/[?#]/)[0].replace(/\/$/, '');
  if (!pathname?.startsWith('/learn/')) return;
  void loadPage(pathname)
    .then(page => page && getTemplate(page.template)())
    .catch(() => undefined);
}
