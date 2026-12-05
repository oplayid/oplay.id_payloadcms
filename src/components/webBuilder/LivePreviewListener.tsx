'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/**
 * Origin yang boleh mengirim perintah refresh live preview: origin iframe itu
 * sendiri (admin & situs satu host) dan origin admin platform (preview di
 * custom domain tenant). Pesan dari iframe/host lain diabaikan.
 */
function previewOrigins(): string[] {
  const origins = new Set<string>()
  if (typeof window !== 'undefined') origins.add(window.location.origin)

  const serverURL = process.env.NEXT_PUBLIC_SERVER_URL
  if (serverURL) {
    try {
      origins.add(new URL(serverURL).origin)
    } catch {
      // Abaikan nilai env yang tidak valid; origin iframe tetap dipakai.
    }
  }

  return [...origins]
}

/**
 * SSR live preview: iframe menerima postMessage dari Payload setiap kali
 * dokumen disimpan/autosave. router.refresh() mengambil ulang data server.
 */
export function LivePreviewListener() {
  const router = useRouter()

  useEffect(() => {
    const origins = previewOrigins()
    const onMessage = (event: MessageEvent) => {
      if (!origins.includes(event.origin)) return
      const type = event.data?.type
      if (type === 'payload-document-event') {
        router.refresh()
      }
    }

    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [router])

  return null
}
