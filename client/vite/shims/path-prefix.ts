// utils/gatsby/path-prefix.js is CommonJS, which browsers can't load directly
// while developing.
import envData from '../../config/env.json';

export const pathPrefix =
  envData.clientLocale === 'english' ? '' : `/${envData.clientLocale}`;
