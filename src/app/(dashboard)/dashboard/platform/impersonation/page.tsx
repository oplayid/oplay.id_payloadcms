import { redirect } from 'next/navigation'

import { isSuperAdmin } from '@/access'
import { translate } from '@/i18n/messages'
import { getPayloadClient, getSessionUser } from '@/lib/legal/auth'
import { getServerAppLocale } from '@/lib/serverLocale'

import { ImpersonationPanel } from './components/impersonation-panel'

export const dynamic = 'force-dynamic'

function asID(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    return id === null || id === undefined ? null : String(id)
  }
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null
}

export default async function ImpersonationPage() {
  const locale = await getServerAppLocale()
  const user = await getSessionUser()
  if (!user || !isSuperAdmin(user)) redirect('/dashboard')

  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'tenants',
    limit: 0,
    depth: 0,
    sort: 'name',
    overrideAccess: true,
  })

  const tenants = (docs as Array<Record<string, unknown>>)
    .map((doc) => ({
      id: asID(doc.id) ?? '',
      label: String(doc.name || doc.slug || doc.id || '-'),
    }))
    .filter((option) => option.id)

  return (
    <div className="space-y-5">
      <header>
        <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
          {translate(locale, 'dashboard.nav.groups.platform')}
        </p>
        <h2 className="mt-1 text-lg font-semibold text-zinc-950 dark:text-zinc-50">
          {translate(locale, 'dashboard.nav.items.impersonation')}
        </h2>
        <p className="mt-1 max-w-3xl text-xs text-zinc-500">
          {translate(locale, 'dashboard.impersonation.pageDescription')}
        </p>
      </header>

      <ImpersonationPanel tenants={tenants} />
    </div>
  )
}
