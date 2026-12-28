/**
 * Builds the site into dist-vite. Three independent parts run at the same time:
 * the lesson data, the app, and a small bundle that renders the homepage.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const require = createRequire(import.meta.url);
const here = import.meta.dirname;
const client = path.resolve(here, '..');
const outDir = path.join(client, 'dist-vite');
const homeDir = path.join(client, 'node_modules/.vite-prototype-home');
const configFile = path.join(here, 'vite.config.mts');

const start = Date.now();
const log = message =>
  console.log(`✓ ${message} (${((Date.now() - start) / 1000).toFixed(1)}s)`);

fs.rmSync(outDir, { recursive: true, force: true });

const writeData = () =>
  new Promise((resolve, reject) => {
    spawn(process.execPath, [path.join(here, 'write-data.cjs'), outDir], {
      stdio: 'inherit'
    }).on('exit', code =>
      code === 0 ? resolve() : reject(Error('Writing the lesson data failed'))
    );
  });

const buildApp = async () => {
  await build({ configFile, logLevel: 'warn', build: { emptyOutDir: false } });
  log('app bundled');
};

const buildHome = async () => {
  await build({
    configFile,
    logLevel: 'error',
    publicDir: false,
    ssr: { noExternal: true },
    build: {
      ssr: path.join(here, 'home.tsx'),
      outDir: homeDir,
      emptyOutDir: true,
      sourcemap: false,
      minify: false,
      rolldownOptions: { output: { entryFileNames: 'home.mjs' } }
    }
  });
};

await Promise.all([writeData(), buildApp(), buildHome()]);

// index.html is the homepage; 200.html answers for every other address.
const { renderHome, renderSpinner } = await import(
  pathToFileURL(path.join(homeDir, 'home.mjs')).href
);
const { homeLocation } = require('../config/env.json');
const home = renderHome({
  site: { siteMetadata: { title: 'freeCodeCamp', siteUrl: homeLocation } }
});
const template = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
const ROOT = 'id="___gatsby">';
if (!template.includes(ROOT)) throw Error('index.html has no #___gatsby');
const fill = html => template.replace(ROOT, () => ROOT + html);

fs.writeFileSync(path.join(outDir, '200.html'), fill(renderSpinner()));
fs.writeFileSync(
  path.join(outDir, 'index.html'),
  fill(home.html).replace('</head>', () => `${home.head}</head>`)
);
log('homepage rendered');
process.exit(0);
