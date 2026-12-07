import './globals.css';
import Providers from './providers';
import SpeedInsightsReporter from '@/components/SpeedInsightsReporter';
import { getCentreIdentity } from '@/lib/centre/server';

// The centre's identity is read when a page is requested, never at build time (plan BRC-r3,
// invariant 9): every route under this layout is rendered on the server per request.
export async function generateMetadata() {
  const identity = await getCentreIdentity();
  return {
    title: `${identity.short_name} — Admin`,
    description: identity.available ? `${identity.name} administration platform.` : undefined,
    robots: { index: false, follow: false, nocache: true },
  };
}

export default async function RootLayout({ children }) {
  const identity = await getCentreIdentity();
  return (
    <html lang="fr" suppressHydrationWarning>
      <body className="font-inter antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-md focus:bg-primary focus:text-white focus:shadow-lg"
        >
          Passer au contenu principal
        </a>
        <Providers identity={identity}>{children}</Providers>
        <SpeedInsightsReporter />
      </body>
    </html>
  );
}
