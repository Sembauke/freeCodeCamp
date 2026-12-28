# Vite prototype

Runs the existing client on Vite and React Router instead of Gatsby. Nothing in
`client/src` was changed; everything new is in this folder.

From `client/`:

| Command             | What it does                                        |
| ------------------- | --------------------------------------------------- |
| `pnpm vite:build`   | Builds the site into `dist-vite`                    |
| `pnpm vite:serve`   | Serves that build on http://localhost:8000          |
| `pnpm vite:develop` | Development server; saved lessons update right away |

It needs the same generated files as Gatsby (`curriculum.json`, `env.json`, the
browser scripts), so run the normal setup first.

## How it works

| File             | Purpose                                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `site-data.cjs`  | Works out the data for each page. It reads the GraphQL queries already in the components and answers them from `curriculum.json`                 |
| `write-data.cjs` | Writes that data to one JSON file per page                                                                                                       |
| `build.mjs`      | Runs the data, the app and the homepage build at the same time                                                                                   |
| `home.tsx`       | Renders the homepage to HTML during the build. Every other page starts with the loading spinner, as on the current site                          |
| `routes.ts`      | Turns `src/pages` and the lesson templates into routes, and loads their data                                                                     |
| `main.tsx`       | Starts the app (replaces `gatsby-browser.tsx`)                                                                                                   |
| `shims/`         | Small replacements for `gatsby`, `@gatsbyjs/reach-router`, the Monaco webpack plugin and two Babel plugins, so components can keep their imports |
| `styles.ts`      | Keeps the stylesheets in the same order as Gatsby                                                                                                |

## Before this could go live

- Only the homepage has its own HTML file. The server has to answer every other
  page address with `200.html`, and return a 404 for missing `/page-data` files.
  `docker/client/Caddyfile` does this if the build contains a `200.html`.
- Page data moved from `/page-data/<page>/page-data.json` to
  `/page-data/<page>.json`. The three tests in `e2e` that replace that file use
  the new address, so they no longer pass on a Gatsby build.
- On this branch, the GitHub checks build this instead of the Gatsby site, and
  run the Playwright tests on it. Deployments still use Gatsby.
- Old browsers: Gatsby adds polyfills for browsers above 0.25% usage. Vite only
  targets recent ones by default.
- Adding Vite 8 also moves Vitest from Vite 7 to 8 in most of the repo. The
  challenge tests pass on it.
- `styles.ts` has to be updated when a stylesheet is added, if its order matters.
