'use client'

import { ChevronDown } from 'lucide-react'
import type { CSSProperties } from 'react'

import type { TenantSwitcherOption } from '@/lib/tenantSwitcher'
import { cn } from '@/lib/legal/utils'

/**
 * Switcher tenant/workspace. Hanya tampil bila pengguna memiliki lebih dari
 * satu tenant. Dashboard dan portal adalah route root-level, jadi perpindahan
 * selalu membuka halaman induk yang sesuai di host tenant tujuan.
 */
export default function TenantSwitcher({
  options,
  className,
  style,
  compact = false,
}: {
  options: TenantSwitcherOption[]
  className?: string
  style?: CSSProperties
  compact?: boolean
}) {
  if (options.length < 2) return null

  const current = options.find((option) => option.current)?.id || options[0].id

  const changeTenant = (id: string) => {
    const option = options.find((entry) => entry.id === id)
    if (!option) return

    const pathname = window.location.pathname || '/'
    const targetPath = pathname.startsWith('/portal') ? '/portal' : '/dashboard'
    const url = `${option.origin.replace(/\/$/, '')}${targetPath}`
    window.location.assign(url)
  }

  return (
    <label className={cn('relative block', className)} style={style}>
      <span className="sr-only">Pilih workspace</span>
      <select
        aria-label="Pilih workspace"
        className={cn(
          'app-focus-ring w-full cursor-pointer appearance-none rounded-lg border border-zinc-200 bg-white text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-300 dark:hover:bg-zinc-800',
          compact ? 'max-w-44 py-1.5 pl-2.5 pr-7' : 'max-w-48 px-2.5 py-1.5',
        )}
        onChange={(event) => changeTenant(event.target.value)}
        value={current}
      >
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
        strokeWidth={1.75}
      />
    </label>
  )
}
