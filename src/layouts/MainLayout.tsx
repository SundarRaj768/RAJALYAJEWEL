import type { ReactNode } from 'react';
import { Header } from '../components/Header';
import { Footer } from '../components/Footer';
import { BagDrawer } from '../components/BagDrawer';
import { SavedDrawer } from '../components/SavedDrawer';
import { FlyToBag } from '../components/FlyToBag';
import { ProductDetail } from '../components/ProductDetail';
import { Announcement } from '../components/Announcement';

export function MainLayout({ children, chromeVisible }: { children: ReactNode; chromeVisible: boolean }) {
  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <Header visible={chromeVisible} />
      <main id="main" tabIndex={-1}>{children}</main>
      <Footer />
      <BagDrawer />
      <SavedDrawer />
      <ProductDetail />
      <FlyToBag />
      {chromeVisible && <Announcement />}
    </>
  );
}
