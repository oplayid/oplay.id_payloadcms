import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { Syne, Inter } from 'next/font/google'
import { getThemeData } from '@/lib/webbuilder/getTheme'
import {
  brandingMetadata,
  getRequestBranding,
} from '@/lib/webbuilder/tenantBranding'
import './globals.css'

const syne = Syne({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-syne',
})

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
})

export async function generateMetadata(): Promise<Metadata> {
  const { branding } = await getRequestBranding()
  return brandingMetadata({
    branding,
    title: branding.brandName,
    description: `Situs resmi ${branding.brandName}.`,
  })
}

type Props = {
  children: React.ReactNode
}

export default async function RootLayout({ children }: Props) {
  const [headersList, { branding, resolved }] = await Promise.all([
    headers(),
    getRequestBranding(),
  ])
  // Template warna mengikuti tema tenant yang ter-resolve dari Host, bukan
  // selalu tema root/platform.
  const theme = await getThemeData(resolved?.tenant?.themePreset)
  const locale = headersList.get('x-locale') === 'en' ? 'en' : 'id'

  const colors = (theme as { colors?: Record<string, string> })?.colors || {}
  const effects = (theme as { effects?: Record<string, string> })?.effects || {}

  const themeStyle = {
    '--theme-bg': colors.bg,
    '--theme-surface': colors.surface,
    '--theme-elevated': colors.elevated,
    '--theme-border': colors.border,
    '--theme-border-hover': colors['border-hover'],
    '--theme-text': colors.text,
    '--theme-muted': colors.muted,
    '--theme-inverse': colors.inverse,
    '--theme-primary': colors.primary,
    '--theme-primary-hover': colors['primary-hover'],
    '--theme-primary-text': colors['primary-text'],
    '--theme-accent': colors.accent,
    '--theme-accent-hover': colors['accent-hover'],
    '--theme-success': colors.success,
    '--theme-warning': colors.warning,
    '--theme-danger': colors.danger,
    '--theme-info': colors.info,
    '--theme-font-heading': 'var(--font-syne), sans-serif',
    '--theme-font-body': 'var(--font-inter), sans-serif',
    '--theme-radius-box': effects['radius-box'],
    '--theme-radius-btn': effects['radius-btn'],
    '--theme-shadow': effects.shadow,
    '--brand-primary': branding.primaryColor,
    '--brand-accent': branding.accentColor,
    '--brand-primary-contrast': '#ffffff',
  } as React.CSSProperties

  return (
    <html lang={locale} className={`${syne.variable} ${inter.variable}`} data-scroll-behavior="smooth">
      <head />
      <body style={themeStyle} className="font-sans antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  )
}
