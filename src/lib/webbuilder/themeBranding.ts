import type { CSSProperties } from 'react'

import type { TenantBranding } from './tenantBranding'

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

function color(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_COLOR.test(value.trim()) ? value.trim() : fallback
}

/** Warna merek diambil dari token tema, bukan input manual tenant. */
export function themeBrandColors(
  theme: unknown,
): Pick<TenantBranding, 'primaryColor' | 'accentColor'> {
  const colors = (theme as { colors?: Record<string, unknown> } | null)?.colors || {}
  return {
    primaryColor: color(colors.primary, '#2563eb'),
    accentColor: color(colors.accent, '#f59e0b'),
  }
}

/** CSS variable untuk login, dashboard, dan situs publik. */
export function brandingStyle(branding: TenantBranding): CSSProperties {
  return {
    '--brand-primary': branding.primaryColor,
    '--brand-accent': branding.accentColor,
    '--brand-primary-contrast': '#ffffff',
    '--theme-primary': branding.primaryColor,
    '--theme-primary-hover': darken(branding.primaryColor),
    '--theme-primary-text': '#ffffff',
    '--theme-accent': branding.accentColor,
    '--theme-accent-hover': darken(branding.accentColor),
    '--theme-ring': branding.primaryColor,
  } as CSSProperties
}

function darken(hex: string, amount = 0.14): string {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex)
  if (!match) return hex
  const value = match[1]
  const expanded =
    value.length === 3
      ? value
          .split('')
          .map((char) => char + char)
          .join('')
      : value
  const channels = [0, 2, 4].map((offset) =>
    Math.max(0, Math.round(parseInt(expanded.slice(offset, offset + 2), 16) * (1 - amount))),
  )
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
}
