'use client'

import { KeyRound } from 'lucide-react'

import { Button } from '@/components/ui/Button'

export default function PocketIDButton() {
  const handleLogin = () => {
    // State + PKCE dibuat di route /api/sso/start (crypto.randomBytes)
    // dan divalidasi ulang di callback. Client tidak pernah melihat secret.
    // Saat tombol dipakai di /admin/login, kembalikan pengguna ke /admin.
    const params = new URLSearchParams(window.location.search)
    const redirect =
      params.get('redirect') || (window.location.pathname.startsWith('/admin') ? '/admin' : '')
    const query = redirect ? `?redirect=${encodeURIComponent(redirect)}` : ''
    window.location.href = `/api/sso/start${query}`
  }

  return (
    <Button className="w-full" onClick={handleLogin} type="button" variant="outline">
      <KeyRound aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
      Masuk dengan SSO
    </Button>
  )
}
