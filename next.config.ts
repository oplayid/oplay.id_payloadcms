import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

function r2PublicHostname(): string | null {
  const raw = (process.env.R2_PUBLIC_URL || '').trim()
  if (!raw) return null
  try {
    return new URL(raw).hostname || null
  } catch {
    return null
  }
}

const r2Host = r2PublicHostname()

const nextConfig: NextConfig = {
  experimental: {
    agentUpgrade: 'security',
  },
  output: 'standalone',
  allowedDevOrigins: ['umkm.oplay.id'],
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
    remotePatterns: r2Host
      ? [
          {
            protocol: 'https',
            hostname: r2Host,
            port: '',
            pathname: '/**',
          },
        ]
      : [],
  },
  // Semua dashboard operasional kini tinggal di /dashboard. Tautan lama
  // dipertahankan sebagai redirect permanen agar bookmark tidak rusak.
  async redirects() {
    const legacy = ['/workspace', '/web-dashboard', '/catalog-dashboard']
    return legacy.flatMap((source) => [
      { source, destination: '/dashboard', permanent: true },
      { source: `${source}/:path*`, destination: '/dashboard/:path*', permanent: true },
    ])
  },
  // Header dasar. HSTS/TLS ditangani reverse proxy Coolify. CSP sengaja tidak
  // dipaksa di sini karena halaman mendukung blok AdvancedHTML dan iframe peta.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
    ]
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
