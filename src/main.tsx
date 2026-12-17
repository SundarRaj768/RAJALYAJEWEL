import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { startMonitoring } from './security/monitoring';
import { startApp } from './pwa/app';
import { createRoot } from 'react-dom/client';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/cormorant-garamond/500-italic.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import './styles/index.css';
import App from './App';
import { bootCatalogue } from './data/live';
import { AppErrorBoundary, watchForStaleCode } from './app/recover';

watchForStaleCode();

// The admin portal is a separate bundle, loaded only at #/admin (or /admin).
const AdminApp = lazy(() => import('./admin/AdminApp'));
const AccountApp = lazy(() => import('./account/AccountApp'));
const CheckoutApp = lazy(() => import('./checkout/CheckoutApp'));
const isAccount = () => /^#\/?account/.test(window.location.hash);
const isCheckout = () => /^#\/?(checkout|order\/|invoice\/)/.test(window.location.hash);
const isAdmin = () => /^#\/?admin/.test(window.location.hash) || /^\/admin\/?$/.test(window.location.pathname);

if (/^\/admin\/?$/.test(window.location.pathname) && !window.location.hash.startsWith('#/admin')) {
  // keep the query: a password-reset link brings ?code=… for Supabase to exchange
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/admin`);
}

// last-known catalogue and theme before the first paint
bootCatalogue();

function Root() {
  const [admin, setAdmin] = useState(isAdmin);
  const [account, setAccount] = useState(isAccount);
  const [checkout, setCheckout] = useState(isCheckout);
  useEffect(() => {
    const on = () => {
      setAdmin(isAdmin());
      setAccount(isAccount());
      setCheckout(isCheckout());
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    // the site fades its own splash; the admin just drops it
    if (admin || account || checkout) document.getElementById('splash')?.remove();
  }, [admin, account, checkout]);
  if (admin) {
    return (
      <Suspense fallback={<div style={{ minHeight: '100svh', display: 'grid', placeItems: 'center' }}>Loading admin…</div>}>
        <AdminApp />
      </Suspense>
    );
  }
  if (account) {
    return (
      <Suspense fallback={<div style={{ minHeight: '100svh', display: 'grid', placeItems: 'center' }}>Loading…</div>}>
        <AccountApp />
      </Suspense>
    );
  }
  if (checkout) {
    return (
      <Suspense fallback={<div style={{ minHeight: '100svh', display: 'grid', placeItems: 'center' }}>Loading checkout…</div>}>
        <CheckoutApp />
      </Suspense>
    );
  }
  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <Root />
    </AppErrorBoundary>
  </StrictMode>,
);
// the app is running: the start-up watchdog in index.html can stand down
(window as Window & { __rjReady?: boolean }).__rjReady = true;

startMonitoring();
startApp();
