import type { CSSProperties, ReactNode } from 'react'
import { headers } from 'next/headers'
import Script from 'next/script'

/**
 * Shell minimum untuk layout root di luar grup `(frontend)` dan `(payload)`.
 *
 * Karena tidak ada `src/app/layout.tsx`, setiap layout di root grup adalah
 * root layout dan wajib merender `<html>` / `<body>` sendiri.
 */
export default async function RootShell({
  children,
  className,
  style,
}: {
  children: ReactNode
  className?: string
  /** Token branding tenant (--brand-* dan --theme-*). */
  style?: CSSProperties
}) {
  const headersList = await headers()
  const lang = headersList.get('x-locale') === 'en' ? 'en' : 'id'

  const bodyClassName = ['app-shell', 'antialiased', className].filter(Boolean).join(' ')

  // Terapkan preferensi tema sebelum hydrasi supaya tidak ada flash terang.
  const themeScript = `try{var t=localStorage.getItem('oplay-theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark')}else{document.documentElement.classList.remove('dark')}}catch(e){}`

  return (
    <html lang={lang} suppressHydrationWarning>
      <body className={bodyClassName} style={style}>
        <Script
          dangerouslySetInnerHTML={{ __html: themeScript }}
          id="oplay-theme-init"
          strategy="beforeInteractive"
        />
        {children}
      </body>
    </html>
  )
}
