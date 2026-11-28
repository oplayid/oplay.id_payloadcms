'use client'

import { Check, LoaderCircle, ShieldAlert, StopCircle } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState, type FormEvent } from 'react'

const MODULE_SCOPES = [
  { value: 'web-builder', label: 'Web Builder' },
  { value: 'legal-cases', label: 'Legal Management' },
  { value: 'ecommerce-catalog', label: 'E-Commerce' },
] as const

type ActiveSession = {
  id: string | number
  tenant: string | null
  scopes: string[] | null
  expiresAt: string
  reason: string
}

type ImpersonationPanelProps = {
  tenants: Array<{ id: string; label: string }>
}

function formatDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('id-ID')
}

export function ImpersonationPanel({ tenants }: ImpersonationPanelProps) {
  const router = useRouter()
  const [tenant, setTenant] = useState(tenants[0]?.id ?? '')
  const [reason, setReason] = useState('')
  const [lifetime, setLifetime] = useState(30)
  const [scopes, setScopes] = useState<string[]>([])
  const [session, setSession] = useState<ActiveSession | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let alive = true

    fetch('/api/platform/impersonation', { cache: 'no-store' })
      .then(async (response) => {
        const data = (await response.json()) as {
          session?: ActiveSession | null
          error?: string
        }
        if (!response.ok) throw new Error(data.error || 'Gagal memeriksa sesi impersonasi.')
        return data
      })
      .then((data) => {
        if (alive) setSession(data.session ?? null)
      })
      .catch((err) => {
        if (alive) {
          setError(err instanceof Error ? err.message : 'Gagal memeriksa sesi impersonasi.')
        }
      })

    return () => {
      alive = false
    }
  }, [])

  function toggleScope(scope: string) {
    setError('')
    if (scope === 'platform') {
      setScopes((current) => (current.includes('platform') ? [] : ['platform']))
      return
    }
    setScopes((current) =>
      current.includes(scope)
        ? current.filter((item) => item !== scope)
        : [...current.filter((item) => item !== 'platform'), scope],
    )
  }

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')

    if (!tenant) return setError('Pilih tenant tujuan.')
    if (!reason.trim()) return setError('Alasan impersonasi wajib diisi.')
    if (scopes.length === 0) return setError('Pilih scope platform atau minimal satu layanan.')

    setLoading(true)
    try {
      const response = await fetch('/api/platform/impersonation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenant,
          reason: reason.trim(),
          lifetimeMinutes: lifetime,
          scopes,
        }),
      })
      const data = (await response.json()) as { session?: ActiveSession; error?: string }
      if (!response.ok) throw new Error(data.error || 'Gagal memulai impersonasi.')

      setSession(data.session ?? null)
      setNotice('Sesi impersonasi aktif. Menu dan data tenant berikutnya mengikuti scope yang dipilih.')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memulai impersonasi.')
    } finally {
      setLoading(false)
    }
  }

  async function stop() {
    setError('')
    setNotice('')
    setLoading(true)
    try {
      const response = await fetch('/api/platform/impersonation', { method: 'DELETE' })
      const data = (await response.json()) as { error?: string }
      if (!response.ok) throw new Error(data.error || 'Gagal mencabut impersonasi.')
      setSession(null)
      setNotice('Sesi impersonasi dicabut.')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencabut impersonasi.')
    } finally {
      setLoading(false)
    }
  }

  const tenantLabel = (id: string | null) =>
    tenants.find((option) => option.id === id)?.label ?? id ?? '-'

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <form
        className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-[#111113]"
        onSubmit={start}
      >
        <div>
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">Mulai sesi</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Superadmin tetap menjadi identitas control plane. Akses tenant hanya berlaku selama sesi
            ini aktif, maksimal 24 jam, dan tercatat di audit log.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
            Tenant tujuan
            <select
              className="app-focus-ring w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              onChange={(event) => setTenant(event.target.value)}
              required
              value={tenant}
            >
              {tenants.length === 0 && <option value="">Tidak ada tenant</option>}
              {tenants.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
            Durasi (menit)
            <input
              className="app-focus-ring w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              max={1440}
              min={5}
              onChange={(event) => setLifetime(Number(event.target.value))}
              type="number"
              value={lifetime}
            />
          </label>
        </div>

        <label className="block space-y-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
          Alasan (audit)
          <textarea
            className="app-focus-ring w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
            onChange={(event) => setReason(event.target.value)}
            placeholder="Misalnya: menangani tiket dukungan #1234"
            required
            rows={3}
            value={reason}
          />
        </label>

        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Scope akses</legend>
          <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
            <input
              checked={scopes.includes('platform')}
              className="h-4 w-4"
              onChange={() => toggleScope('platform')}
              type="checkbox"
            />
            Platform — seluruh layanan tenant
          </label>
          {MODULE_SCOPES.map((module) => (
            <label
              className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400"
              key={module.value}
            >
              <input
                checked={scopes.includes(module.value)}
                className="h-4 w-4"
                onChange={() => toggleScope(module.value)}
                type="checkbox"
              />
              {module.label}
            </label>
          ))}
        </fieldset>

        {error && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        )}
        {notice && (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
            {notice}
          </p>
        )}

        <button
          className="app-focus-ring inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          disabled={loading || tenants.length === 0}
          type="submit"
        >
          {loading ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Check aria-hidden="true" className="h-4 w-4" />}
          Mulai impersonasi
        </button>
      </form>

      <aside className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-[#111113]">
        <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">Sesi aktif</h2>
        {session ? (
          <div className="mt-4 space-y-3 text-xs text-zinc-600 dark:text-zinc-400">
            <p>
              <span className="block text-zinc-400">Tenant</span>
              <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                {tenantLabel(session.tenant)}
              </span>
            </p>
            <p>
              <span className="block text-zinc-400">Scope</span>
              {session.scopes?.join(', ') || 'platform'}
            </p>
            <p>
              <span className="block text-zinc-400">Berlaku sampai</span>
              {formatDate(session.expiresAt)}
            </p>
            <p>
              <span className="block text-zinc-400">Alasan</span>
              {session.reason}
            </p>
            <button
              className="app-focus-ring inline-flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              disabled={loading}
              onClick={() => void stop()}
              type="button"
            >
              <StopCircle aria-hidden="true" className="h-4 w-4" />
              Cabut sesi
            </button>
          </div>
        ) : (
          <p className="mt-4 flex items-start gap-2 text-xs text-zinc-500">
            <ShieldAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            Belum ada sesi impersonasi aktif.
          </p>
        )}
      </aside>
    </div>
  )
}
