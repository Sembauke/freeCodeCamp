import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { compileFunction } from 'node:vm';

import react from '@vitejs/plugin-react';
import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite';

const require = createRequire(import.meta.url);
const here = import.meta.dirname;
const client = path.resolve(here, '..');

const { pathPrefix } = require('../utils/gatsby/path-prefix') as {
  pathPrefix: string;
};
const { clientLocale } = require('../config/env.json') as {
  clientLocale: string;
};
const { rtlLangs } = require('@freecodecamp/shared/config/i18n') as {
  rtlLangs: string[];
};
const base = `${pathPrefix}/`;

interface Site {
  page(pagePath: string): unknown;
  shared(name: string): unknown;
  replace(challenges: unknown[]): void;
  remove(block: string, name: string): void;
}

/** Runs preval`...` while building, so only the chosen language is bundled. */
const preval = (): Plugin => ({
  name: 'fcc-preval',
  enforce: 'pre',
  transform: {
    filter: { id: /\/client\/(src|i18n)\/.*\.[jt]sx?$/, code: /preval`/ },
    handler(code, id) {
      const localRequire = createRequire(id);
      return {
        code: code.replace(/preval`([^`]*)`/g, (_match, body: string) => {
          const module = { exports: undefined as unknown };
          const run = compileFunction(body, ['require', 'module']) as (
            require: NodeRequire,
            exported: typeof module
          ) => void;
          run(localRequire, module);
          return JSON.stringify(module.exports) ?? 'undefined';
        }),
        map: null
      };
    }
  }
});

/** Replaces graphql`query Name {...}` with 'Name'. */
const graphqlNames = (): Plugin => ({
  name: 'fcc-graphql-names',
  enforce: 'pre',
  transform: {
    filter: { id: /\/client\/src\/.*\.tsx?$/, code: /graphql`/ },
    handler: code => ({
      code: code.replace(
        /graphql`\s*query (\w+)[^`]*`/g,
        (text, name: string) =>
          // Keep the number of lines the same, so source maps still fit.
          `'${name}'${'\n'.repeat(text.split('\n').length - 1)}`
      ),
      map: null
    })
  }
});

/** The tags gatsby-ssr.tsx puts in every page. */
const headTags = (): Plugin => ({
  name: 'fcc-head-tags',
  transformIndexHtml(html) {
    const read = (file: string) =>
      fs.readFileSync(path.join(client, file), 'utf8');
    const metaTags = JSON.parse(
      read(`i18n/locales/${clientLocale}/meta-tags.json`)
    ) as Record<string, string>;
    const description = metaTags['social-description'];
    const image =
      'https://cdn.freecodecamp.org/platform/universal/fcc_meta_1920X1080-indigo.png';
    const themeScript = /__html: `([^`]*)`/.exec(read('utils/tags.tsx'))![1];

    const meta = (attrs: Record<string, string>): HtmlTagDescriptor => ({
      tag: 'meta',
      attrs,
      injectTo: 'head'
    });
    const link = (attrs: Record<string, string>): HtmlTagDescriptor => ({
      tag: 'link',
      attrs,
      injectTo: 'head'
    });
    const tags = [
      meta({ name: 'og:title', content: 'freeCodeCamp.org' }),
      meta({ name: 'og:description', content: description }),
      meta({ property: 'og:image', content: image }),
      meta({ name: 'twitter:card', content: 'summary_large_image' }),
      meta({ name: 'twitter:image:src', content: image }),
      meta({ name: 'twitter:title', content: 'freeCodeCamp.org' }),
      meta({ name: 'twitter:description', content: description }),
      meta({ name: 'monetization', content: '$ilp.uphold.com/LJmbPn7WD4JB' }),
      link({
        rel: 'icon',
        type: 'image/png',
        href: `${base}favicon-32x32.png`
      }),
      link({
        rel: 'manifest',
        href: `${base}manifest.webmanifest`,
        crossorigin: 'anonymous'
      }),
      ...[48, 72, 96, 144, 192, 256, 384, 512].map(size =>
        link({
          rel: 'apple-touch-icon',
          sizes: `${size}x${size}`,
          href: `${base}icons/icon-${size}x${size}.png`
        })
      ),
      {
        tag: 'script',
        children: themeScript,
        injectTo: 'body-prepend' as const
      }
    ];
    return {
      html: rtlLangs.includes(clientLocale)
        ? html.replace('<html ', '<html dir="rtl" ')
        : html,
      tags
    };
  }
});

/**
 * While developing, answers requests for page data from memory and rebuilds a
 * lesson as soon as its file is saved.
 */
const developmentData = (): Plugin => ({
  name: 'fcc-development-data',
  apply: 'serve',
  configureServer(server) {
    const { loadSite } = require('./site-data.cjs') as {
      loadSite: () => Site;
    };
    const { replaceChallengeNodes, localeChallengesRootDir } =
      require('../utils/build-challenges') as {
        replaceChallengeNodes: () => (lesson: string) => Promise<unknown[]>;
        localeChallengesRootDir: string;
      };
    const site = loadSite();
    const rebuild = replaceChallengeNodes();

    server.middlewares.use(`${base}page-data`, (request, response) => {
      const name = decodeURI(request.url!.split('?')[0]).replace(/\.json$/, '');
      const shared = /^\/shared\/(\w+)$/.exec(name);
      const data = shared ? site.shared(shared[1]) : site.page(name);
      response.statusCode = data ? 200 : 404;
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify(data ?? null));
    });

    server.watcher.add(localeChallengesRootDir);
    const update = async (file: string) => {
      if (!file.startsWith(localeChallengesRootDir) || !file.endsWith('.md'))
        return;
      const lesson = path.relative(localeChallengesRootDir, file);
      try {
        if (fs.existsSync(file)) site.replace(await rebuild(lesson));
        else
          site.remove(
            path.basename(path.dirname(file)),
            path.basename(file, '.md')
          );
        server.config.logger.info(`lesson updated: ${lesson}`, {
          timestamp: true
        });
        server.ws.send({ type: 'full-reload' });
      } catch (error) {
        server.config.logger.error(`${lesson}: ${(error as Error).message}`);
      }
    };
    server.watcher.on('change', file => void update(file));
    server.watcher.on('add', file => void update(file));
    server.watcher.on('unlink', file => void update(file));
  }
});

/** Lets `vite preview` answer page addresses with 200.html, like a host would. */
const previewFallback = (): Plugin => ({
  name: 'fcc-preview-fallback',
  configurePreviewServer(server) {
    const outDir = path.join(client, 'dist-vite');
    server.middlewares.use((request, response, next) => {
      const { pathname } = new URL(request.url!, 'http://localhost');
      if (pathname.startsWith(`${base}page-data/`)) {
        const file = path.join(
          outDir,
          decodeURIComponent(pathname.slice(base.length))
        );
        if (file.startsWith(outDir) && fs.existsSync(file)) return next();
        response.statusCode = 404;
        return response.end();
      }
      if (pathname !== base && !path.extname(pathname)) {
        response.setHeader('Content-Type', 'text/html; charset=utf-8');
        return response.end(fs.readFileSync(path.join(outDir, '200.html')));
      }
      next();
    });
  }
});

// Browser versions of Node.js modules, the same as in gatsby-node.ts.
const browserModules = [
  { find: /^path$/, replacement: require.resolve('path-browserify') },
  { find: /^crypto$/, replacement: require.resolve('crypto-browserify') },
  { find: /^stream$/, replacement: require.resolve('stream-browserify') },
  { find: /^util$/, replacement: require.resolve('util/util.js') },
  { find: /^buffer$/, replacement: require.resolve('buffer/index.js') },
  { find: /^url$/, replacement: require.resolve('url/url.js') }
];

export default defineConfig(({ isSsrBuild }) => ({
  root: here,
  base,
  publicDir: path.join(client, 'static'),
  cacheDir: path.join(client, 'node_modules/.vite-prototype'),
  plugins: [
    preval(),
    graphqlNames(),
    react({ jsxRuntime: 'classic' }),
    headTags(),
    developmentData(),
    previewFallback()
  ],
  define: {
    global: 'globalThis',
    // redux/create-store.ts has a webpack-only hot reload block.
    'module.hot': 'undefined'
  },
  resolve: {
    alias: [
      { find: /^gatsby$/, replacement: path.join(here, 'shims/gatsby.tsx') },
      {
        find: /^@gatsbyjs\/reach-router$/,
        replacement: path.join(here, 'shims/reach-router.tsx')
      },
      {
        find: /^.*\/gatsby\/path-prefix$/,
        replacement: path.join(here, 'shims/path-prefix.ts')
      },
      {
        find: /^react-monaco-editor$/,
        replacement: path.join(here, 'shims/react-monaco-editor.ts')
      },
      { find: /^prismjs$/, replacement: path.join(here, 'shims/prism.ts') },
      ...(isSsrBuild ? [] : browserModules)
    ],
    dedupe: ['react', 'react-dom']
  },
  css: { postcss: client },
  server: {
    port: 8000,
    strictPort: true,
    fs: { allow: [path.resolve(client, '..')] }
  },
  preview: { port: 8000, strictPort: true },
  build: {
    outDir: path.join(client, 'dist-vite'),
    emptyOutDir: true,
    sourcemap: true,
    // One stylesheet, like the current site, so rules keep their order.
    cssCodeSplit: false,
    // The default (lightningcss) turns old Firefox and IE placeholder rules
    // into :placeholder-shown, which restyles the inputs themselves.
    cssMinify: 'esbuild',
    chunkSizeWarningLimit: 10_000
  },
  worker: { format: 'es' }
}));
