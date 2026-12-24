import type { JSX } from 'react';
import { Layout } from './components/Layout.js';
import { SmoothScrollProvider } from './components/SmoothScrollProvider.js';
import { AccountPage, LoginPage, NotFoundPage, SignupPage } from './pages/AuthPages.js';
import { DocsPage } from './pages/DocsPage.js';
import { HomePage } from './pages/HomePage.js';
import { PricingPage } from './pages/PricingPage.js';
import { RouterProvider, useRouter } from './router.js';

function ActiveRoute(): JSX.Element {
  const { route } = useRouter();

  switch (route.kind) {
    case 'home':
      return <HomePage />;
    case 'docs-index':
      return <DocsPage />;
    case 'docs-page':
      return route.docSlug ? <DocsPage slug={route.docSlug} /> : <DocsPage />;
    case 'pricing':
      return <PricingPage />;
    case 'login':
      return <LoginPage />;
    case 'signup':
      return <SignupPage />;
    case 'account':
      return <AccountPage />;
    case 'not-found':
      return <NotFoundPage />;
  }
}

export function App(): JSX.Element {
  return (
    <RouterProvider>
      <SmoothScrollProvider>
        <Layout>
          <ActiveRoute />
        </Layout>
      </SmoothScrollProvider>
    </RouterProvider>
  );
}
