import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'),
  title: 'Silteme — сатылатын сілтеме / ссылка, которая продаёт',
  description: 'Link in bio for Kazakhstan sellers: products, Kaspi payments, Telegram orders.',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0e8a6e' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="kk">
      <body>{children}</body>
    </html>
  );
}
