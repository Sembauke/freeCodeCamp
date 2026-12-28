// Loads the JSON files that write-data.cjs creates.
import { baseUrl } from './base-url';

export interface PageData {
  template: string;
  shared: string[];
  data: Record<string, unknown>;
  pageContext: Record<string, unknown>;
}

const pages = new Map<string, Promise<PageData | null>>();
const shared = new Map<string, Promise<void>>();
const sharedResults = new Map<string, unknown>();

async function getJson<T>(file: string): Promise<T | null> {
  const response = await fetch(`${baseUrl}page-data/${file}.json`);
  const isJson = response.headers.get('content-type')?.includes('json');
  // Static hosts may answer with index.html when a file doesn't exist.
  if (response.status === 404 || (response.ok && !isJson)) return null;
  if (!response.ok) throw Error(`Could not load ${file}: ${response.status}`);
  return (await response.json()) as T;
}

function remember<T>(
  cache: Map<string, Promise<T>>,
  key: string,
  load: () => Promise<T>
) {
  let promise = cache.get(key);
  if (!promise) {
    promise = load();
    cache.set(key, promise);
    // Allow another attempt after a network error.
    promise.catch(() => cache.delete(key));
  }
  return promise;
}

export const loadPage = (pagePath: string) =>
  remember(pages, pagePath, () =>
    getJson<PageData>(pagePath.replace(/^\/|\/$/g, ''))
  );

export const loadShared = (name: string) =>
  remember(shared, name, async () => {
    sharedResults.set(name, await getJson(`shared/${name}`));
  });

export function readShared(name: string): unknown {
  if (sharedResults.has(name)) return sharedResults.get(name);
  // Not loaded with the page: React shows the nearest Suspense fallback until
  // it is here.
  // oxlint-disable-next-line typescript/only-throw-error
  throw loadShared(name);
}

export const provideShared = (name: string, data: unknown) => {
  sharedResults.set(name, data);
};
