import type { NextConfig } from 'next';
import type { RemotePattern } from 'next/dist/shared/lib/image-config';

// El Supabase configurado (stack local o dominio propio): host exacto y solo la ruta pública.
function patronSupabase(): RemotePattern[] {
  try {
    const { protocol, hostname, port } = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
    // Un comodín en el host abriría next/image a otros dominios.
    if ((protocol !== 'http:' && protocol !== 'https:') || hostname.includes('*')) return [];
    return [{ protocol: protocol === 'http:' ? 'http' : 'https', hostname, port, pathname: '/storage/v1/object/public/**' }];
  } catch {
    return [];
  }
}

const nextConfig: NextConfig = {
  typedRoutes: true,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
      },
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
      ...patronSupabase(),
    ],
  },
  async rewrites() {
    return [
      {
        source: '/tiendas/@:slug',
        destination: '/tiendas/:slug'
      }
    ];
  }
};

export default nextConfig;
