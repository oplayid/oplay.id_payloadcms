'use client'

import { GitBranch } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import type { BranchOption } from '@/lib/branchSwitcher'
import { cn } from '@/lib/legal/utils'

const COOKIE_NAME = 'payload-branch'
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30

export function BranchSwitcher({
  options,
  collapsed = false,
  className,
}: {
  options: BranchOption[]
  collapsed?: boolean
  className?: string
}) {
  const router = useRouter()
  const locale = useAppLocale()
  const [override, setOverride] = useState<string | null>(null)
  const currentID = override ?? options.find((option) => option.current)?.id ?? options[0]?.id ?? ''

  if (options.length === 0) return null

  function change(id: string) {
    setOverride(id)
    document.cookie = id
      ? `${COOKIE_NAME}=${encodeURIComponent(id)}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax`
      : `${COOKIE_NAME}=; path=/; max-age=0; samesite=lax`
    router.refresh()
  }

  const current = options.find((option) => option.id === currentID) ?? options[0]

  if (collapsed) {
    return (
      <div
        className={cn('flex justify-center', className)}
        title={translate(locale, 'dashboard.shell.branchCurrent', { branch: current.label })}
      >
        <GitBranch aria-hidden="true" className="h-4 w-4 text-zinc-500" strokeWidth={1.75} />
      </div>
    )
  }

  return (
    <label className={cn('block', className)}>
      <span className="sr-only">{translate(locale, 'dashboard.access.selectBranch')}</span>
      <span className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-300 dark:hover:bg-zinc-800">
        <GitBranch aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        <select
          aria-label={translate(locale, 'dashboard.access.selectBranch')}
          className="app-focus-ring min-w-0 flex-1 cursor-pointer appearance-none bg-transparent text-xs outline-none"
          onChange={(event) => change(event.target.value)}
          value={current.id}
        >
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </span>
    </label>
  )
}
