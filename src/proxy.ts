import { NextResponse, type NextRequest } from 'next/server'

import {
  ADMIN_GATE_COOKIE,
  ADMIN_GATE_VALUE,
  LOGIN_GATE_COOKIE,
  LOGIN_GATE_VALUE,
} from '@/lib/authFlow'

const PUBLIC_FILE = /\.(?:avif|css|eot|gif|ico|jpeg|jpg|js|json|map|mjs|otf|png|svg|ttf|txt|webmanifest|webp|woff|woff2|xml)$/i

/**
 * Dua tanggung jawab ringan (tanpa akses database):
 *
 * 1. Gate alur /admin: view bawaan Payload (/admin dan /admin/login) tetap
 *    dipakai, tetapi hanya boleh dibuka setelah pengguna melewati /login
 *    universal, yang ditandai dengan cookie httpOnly. Satu-satunya
 *    pengecualian adalah /admin/create-first-user untuk instalasi awal.
 * 2. Locale routing: `/id/...` -> redirect permanen ke `/...`, dan simpan
 *    locale aktif di header `x-locale` untuk root layout.
 *
 * Redirect dashboard lama (`/workspace`, `/web-dashboard`,
 * `/catalog-dashboard`) ditangani sekali di `next.config.ts`.
 *
 * Resolusi tenant/subpath/subdomain dilakukan di server components
 * (pageBuilder), bukan di proxy, agar tidak ada query database di edge.
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  // Payload membuat akun pertama lewat /admin/create-first-user. Route ini
  // sengaja dikecualikan dari gate: kalau database sudah punya user, Payload
  // sendiri yang redirect balik ke /admin, jadi tidak membuka celah akses.
  const createFirstUserPath = '/admin/create-first-user'
  if (
    pathname === createFirstUserPath ||
    pathname === `${createFirstUserPath}/`
  ) {
    return NextResponse.next()
  }

  // Gate /admin lebih ketat daripada gate login biasa: cookie admin hanya
  // diterbitkan untuk role superadmin. Pemeriksaan ini sengaja sebelum
  // PUBLIC_FILE agar tidak ada path /admin/*.json yang lolos dari gate.
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    const loggedIn = req.cookies.get(LOGIN_GATE_COOKIE)?.value === LOGIN_GATE_VALUE
    const adminAllowed = req.cookies.get(ADMIN_GATE_COOKIE)?.value === ADMIN_GATE_VALUE
    if (!loggedIn) {
      const url = req.nextUrl.clone()
      url.pathname = '/login'
      url.search = ''
      url.searchParams.set('error', 'AdminOnly')
      return NextResponse.redirect(url)
    }
    if (!adminAllowed) {
      const url = req.nextUrl.clone()
      url.pathname = '/dashboard'
      url.search = ''
      return NextResponse.redirect(url)
    }
    return NextResponse.next()
  }

  if (PUBLIC_FILE.test(pathname)) {
    return NextResponse.next()
  }

  if (
    pathname.startsWith('/api') ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/preview')
  ) {
    return NextResponse.next()
  }

  const parts = pathname.split('/').filter(Boolean)

  if (parts[0] === 'id') {
    const url = req.nextUrl.clone()
    url.pathname = `/${parts.slice(1).join('/')}` || '/'
    return NextResponse.redirect(url, 308)
  }

  const headers = new Headers(req.headers)
  headers.set('x-locale', parts[0] === 'en' ? 'en' : 'id')

  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api|preview).*)'],
}
