import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Navbar } from '@/components/ui/navbar';
import './globals.css';

export const metadata: Metadata = {
  title: 'Remata | Subastas online en Bolivia',
  description:
    'Remata conecta compradores y vendedores en Bolivia con subastas confiables, rápidas y pensadas para celular.',
  metadataBase: new URL('https://remata.bo')
};

type RootLayoutProps = {
  children: ReactNode;
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="es-BO">
      <body>
        <Navbar />
        {/* pb-16 en mobile para el bottom nav */}
        <div className="pb-16 sm:pb-0">
          {children}
        </div>
      </body>
    </html>
  );
}
