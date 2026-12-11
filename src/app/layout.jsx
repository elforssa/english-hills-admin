import './globals.css';
import Providers from './providers';
import SpeedInsightsReporter from '@/components/SpeedInsightsReporter';

export const metadata = {
  // Prebuilt, the same for every centre (plan BRC-r4, D12 = A): the provider adds the
  // centre's short name once its identity is loaded.
  title: 'Administration',
  description: 'Plateforme d’administration du centre.',
  robots: { index: false, follow: false, nocache: true },
};

export default function RootLayout({ children }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body className="font-inter antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-md focus:bg-primary focus:text-white focus:shadow-lg"
        >
          Passer au contenu principal
        </a>
        <Providers>{children}</Providers>
        <SpeedInsightsReporter />
      </body>
    </html>
  );
}
