import type { CSSProperties } from 'react'

import type { TenantBranding } from '@/lib/webbuilder/tenantBranding'

/**
 * Logo tenant untuk halaman login/dashboard. Memakai CSS background agar URL
 * media dari R2/S3 tidak perlu mendaftar remotePatterns pada next/image.
 */
export default function TenantLogo({
  branding,
  className,
  style,
}: {
  branding: Pick<TenantBranding, 'brandName' | 'logoLight'>
  className?: string
  style?: CSSProperties
}) {
  const logo = branding.logoLight
  if (logo) {
    const escapedLogo = logo.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    return (
      <div
        aria-label={branding.brandName}
        className={className}
        role="img"
        style={{
          backgroundImage: `url("${escapedLogo}")`,
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
          backgroundSize: 'contain',
          ...style,
        }}
      />
    )
  }

  const initials = branding.brandName.trim().slice(0, 2).toUpperCase() || 'P'
  return (
    <div
      aria-label={branding.brandName}
      className={className}
      role="img"
      style={{
        alignItems: 'center',
        background: 'var(--brand-primary, #2563eb)',
        color: '#ffffff',
        display: 'flex',
        fontSize: '0.75rem',
        fontWeight: 700,
        justifyContent: 'center',
        letterSpacing: '0.02em',
        ...style,
      }}
    >
      {initials}
    </div>
  )
}
