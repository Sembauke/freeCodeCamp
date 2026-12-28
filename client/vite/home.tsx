// Renders the homepage to HTML while building, so visitors and search engines
// get its content before any JavaScript runs. Every other page starts with the
// loading spinner, as it does on the current site.
import React from 'react';
import { renderToString } from 'react-dom/server';
import Helmet from 'react-helmet';
import { I18nextProvider } from 'react-i18next';
import { Provider } from 'react-redux';
import { StaticRouter } from 'react-router';
import { Elements } from '@stripe/react-stripe-js';

import i18n from '../i18n/config';
import GrowthBookProvider from '../src/components/growth-book/growth-book-wrapper';
import { Loader } from '../src/components/helpers';
import IndexPage from '../src/pages/index';
import { createStore } from '../src/redux/create-store';
import layoutSelector from '../utils/gatsby/layout-selector';
import { provideShared } from './load-data';

export function renderHome(siteData: unknown) {
  provideShared('SEO', siteData);
  const basename = import.meta.env.BASE_URL;
  const props = { location: { pathname: basename }, params: {}, path: '/' };
  const Page = IndexPage as React.ComponentType<typeof props>;
  const html = renderToString(
    <Provider store={createStore()}>
      <I18nextProvider i18n={i18n}>
        <GrowthBookProvider>
          <Elements stripe={null}>
            <StaticRouter basename={basename} location={basename}>
              <div id='gatsby-focus-wrapper' style={{ outline: 'none' }}>
                {layoutSelector({
                  element: <Page {...props} />,
                  props: props as unknown as Parameters<
                    typeof layoutSelector
                  >[0]['props']
                })}
              </div>
            </StaticRouter>
          </Elements>
        </GrowthBookProvider>
      </I18nextProvider>
    </Provider>
  );
  const { title, meta, link } = Helmet.renderStatic();
  return {
    html,
    head: `${title.toString()}${meta.toString()}${link.toString()}`
  };
}

export const renderSpinner = () => renderToString(<Loader fullScreen={true} />);
