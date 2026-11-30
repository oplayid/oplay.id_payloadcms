'use client'

import {
  ArrowUpRight,
  CalendarClock,
  FileText,
  Globe2,
  Inbox,
  BriefcaseBusiness,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'

import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import { badgeTone } from '@/lib/legal/dashboard'
import { cn } from '@/lib/legal/utils'

export type ActivityItem = {
  id: string
  title: string
  subtitle: string
  meta?: string
  status?: string
  statusLabel?: string
  href: string
}

export type ActivityTab = {
  id: string
  label: string
  icon: 'briefcase' | 'calendar' | 'inbox' | 'globe' | 'file'
  items: ActivityItem[]
}

const ICONS: Record<ActivityTab['icon'], LucideIcon> = {
  briefcase: BriefcaseBusiness,
  calendar: CalendarClock,
  inbox: Inbox,
  globe: Globe2,
  file: FileText,
}

export function ActivityTabs({ tabs }: { tabs: ActivityTab[] }) {
  const locale = useAppLocale()
  const [activeTab, setActiveTab] = useState(tabs[0]?.id ?? '')
  const [status, setStatus] = useState('')
  const tab = tabs.find((item) => item.id === activeTab) ?? tabs[0]

  const statuses = useMemo(() => {
    if (!tab) return []
    return [...new Set(tab.items.map((item) => item.status).filter(Boolean))] as string[]
  }, [tab])

  if (!tab) {
    return (
      <section className="rounded-xl border border-zinc-200 bg-white p-6 text-sm text-zinc-500 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-400">
        {translate(locale, 'dashboard.home.activity.empty')}
      </section>
    )
  }

  const visible = status ? tab.items.filter((item) => item.status === status) : tab.items
  const Icon = ICONS[tab.icon]

  function selectTab(id: string) {
    setActiveTab(id)
    setStatus('')
  }

  return (
    <section className="flex min-h-[360px] flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111113]">
      <div className="flex items-center gap-1 overflow-x-auto border-b border-zinc-200 px-2 dark:border-zinc-800">
        {tabs.map((item) => {
          const TabIcon = ICONS[item.icon]
          const active = item.id === tab.id
          return (
            <button
              aria-pressed={active}
              className={cn(
                'app-focus-ring relative flex shrink-0 items-center gap-2 px-3 py-3 text-xs font-medium transition-colors',
                active
                  ? 'text-zinc-950 dark:text-zinc-50'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100',
              )}
              key={item.id}
              onClick={() => selectTab(item.id)}
              type="button"
            >
              <TabIcon aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
              {item.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-2 bottom-0 h-0.5 rounded-t"
                  style={{ background: 'var(--brand-primary, #18181b)' }}
                />
              )}
            </button>
          )
        })}
      </div>

      {statuses.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-100 px-4 py-2 dark:border-zinc-800/70">
          <button
            className={cn(
              'app-focus-ring rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 transition-colors',
              !status
                ? 'bg-zinc-900 text-white ring-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:ring-zinc-100'
                : 'bg-white text-zinc-500 ring-zinc-200 hover:bg-zinc-100 dark:bg-transparent dark:text-zinc-400 dark:ring-zinc-700 dark:hover:bg-zinc-800',
            )}
            onClick={() => setStatus('')}
            type="button"
          >
            {translate(locale, 'common.all')}
          </button>
          {statuses.slice(0, 6).map((value) => (
            <button
              className={cn(
                'app-focus-ring rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 transition-colors',
                status === value
                  ? 'bg-zinc-900 text-white ring-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:ring-zinc-100'
                  : 'bg-white text-zinc-500 ring-zinc-200 hover:bg-zinc-100 dark:bg-transparent dark:text-zinc-400 dark:ring-zinc-700 dark:hover:bg-zinc-800',
              )}
              key={value}
              onClick={() => setStatus(value)}
              type="button"
            >
              {tab.items.find((item) => item.status === value)?.statusLabel ?? value}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 px-4 pt-3 text-xs text-zinc-400">
        <Icon aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
        {tab.label} ·{' '}
        {translate(locale, 'dashboard.home.activity.count', { count: visible.length })}
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-3">
        {visible.length === 0 ? (
          <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 text-center">
            <Icon aria-hidden="true" className="h-5 w-5 text-zinc-300 dark:text-zinc-600" strokeWidth={1.75} />
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {translate(locale, status ? 'dashboard.home.activity.emptyFilter' : 'dashboard.home.activity.empty')}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
            {visible.slice(0, 8).map((item) => (
              <li className="group flex items-center gap-3 py-3" key={item.id}>
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-[10px] font-semibold text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                >
                  {item.meta ?? '•'}
                </span>
                <div className="min-w-0 flex-1">
                  <Link className="block truncate text-sm font-medium hover:underline" href={item.href}>
                    {item.title}
                  </Link>
                  <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{item.subtitle}</p>
                </div>
                {item.statusLabel && (
                  <span
                    className={cn(
                      'hidden shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 sm:inline-flex',
                      badgeTone(item.status),
                    )}
                  >
                    {item.statusLabel}
                  </span>
                )}
                <Link
                  aria-label={translate(locale, 'dashboard.home.activity.open', { name: item.title })}
                  className="app-focus-ring shrink-0 rounded-md p-1.5 text-zinc-300 opacity-0 transition-opacity hover:bg-zinc-100 hover:text-zinc-900 group-hover:opacity-100 dark:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
                  href={item.href}
                >
                  <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
