'use client'

import { AlertCircle, ArrowRight, CornerDownLeft, Loader2, Search, X, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'

import { Button } from '@/components/ui/Button'
import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import { cn } from '@/lib/legal/utils'

import { globalSearchAction, type SearchHit } from '../actions'

export type CommandItem = {
  id: string
  group: string
  label: string
  detail?: string
  href: string
  icon: LucideIcon
}

type FlatItem = CommandItem | (SearchHit & { icon?: LucideIcon })

function isCommandItem(item: FlatItem): item is CommandItem {
  return 'icon' in item && Boolean(item.icon)
}

export function CommandPalette({
  brandName,
  commands,
  onClose,
  onNavigate,
}: {
  brandName: string
  commands: CommandItem[]
  onClose: () => void
  onNavigate: (href: string) => void
}) {
  const locale = useAppLocale()
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState<{ query: string; hits: SearchHit[] } | null>(null)
  const [activeState, setActiveState] = useState<{ query: string; index: number }>({
    query: '',
    index: 0,
  })
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const keyword = query.trim()

  useEffect(() => {
    if (keyword.length < 2) return

    let alive = true
    const timer = setTimeout(() => {
      globalSearchAction(keyword)
        .then((results) => {
          if (alive) setSearch({ query: keyword, hits: results })
        })
        .catch(() => {
          if (alive) setSearch({ query: keyword, hits: [] })
        })
    }, 220)

    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [keyword])

  const hits = keyword.length < 2 ? [] : search?.query === keyword ? search.hits : []
  const loading = keyword.length >= 2 && search?.query !== keyword

  const localKeyword = keyword.toLowerCase()
  const localCommands = useMemo(() => {
    if (!localKeyword) return commands
    return commands.filter((item) =>
      `${item.group} ${item.label} ${item.detail ?? ''}`.toLowerCase().includes(localKeyword),
    )
  }, [commands, localKeyword])

  const dataCommands: CommandItem[] = hits.map((hit) => ({
    id: `data-${hit.href}`,
    group: hit.group,
    label: hit.label,
    detail: hit.detail,
    href: hit.href,
    icon: ArrowRight,
  }))

  const flatItems: FlatItem[] = [...localCommands, ...dataCommands].slice(0, 16)
  const active = activeState.query === query ? activeState.index : 0
  const setActive = (index: number) => setActiveState({ query, index })

  const groups = flatItems.reduce<Record<string, FlatItem[]>>((accumulator, item) => {
    accumulator[item.group] = [...(accumulator[item.group] ?? []), item]
    return accumulator
  }, {})

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive(Math.min(active + 1, flatItems.length - 1))
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive(Math.max(active - 1, 0))
    }
    if (event.key === 'Enter' && flatItems[active]) {
      event.preventDefault()
      onNavigate(flatItems[active].href)
    }
  }

  let itemIndex = -1

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-zinc-950/40 px-4 pt-[9vh] backdrop-blur-sm">
      <button aria-label={translate(locale, 'dashboard.collection.closeSearch')} className="absolute inset-0" onClick={onClose} type="button" />
      <div
        aria-label={translate(locale, 'common.search')}
        className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-zinc-200 bg-white/90 shadow-2xl backdrop-blur-xl dark:border-zinc-800 dark:bg-[#111113]/90"
        role="dialog"
      >
        <div className="flex items-center gap-3 border-b border-zinc-200 px-4 dark:border-zinc-800">
          <Search aria-hidden="true" className="h-4 w-4 text-zinc-400" strokeWidth={1.75} />
          <input
            className="app-focus-ring h-14 flex-1 bg-transparent text-sm text-zinc-950 outline-none placeholder:text-zinc-400 dark:text-zinc-50 dark:placeholder:text-zinc-600"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={translate(locale, 'dashboard.collection.searchPlaceholder')}
            ref={inputRef}
            value={query}
          />
          {loading && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-zinc-400" />}
          <Button aria-label={translate(locale, 'common.close')} onClick={onClose} size="icon" variant="ghost">
            <X aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>

        <div className="h-0.5 app-brand-rule" style={{ '--brand-rule-size': '18%' } as CSSProperties} />

        <div className="max-h-[58vh] overflow-y-auto p-2">
          {!keyword && (
            <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
              {translate(locale, 'dashboard.shell.quickActions')} &amp;{' '}
              {translate(locale, 'dashboard.shell.navigation')}
            </p>
          )}

          {flatItems.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-3 py-10 text-center">
              {loading ? (
                <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-zinc-400" />
              ) : (
                <AlertCircle aria-hidden="true" className="h-5 w-5 text-zinc-400" strokeWidth={1.75} />
              )}
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {keyword.length < 2
                  ? translate(locale, 'dashboard.collection.minQuery')
                  : loading
                    ? translate(locale, 'dashboard.collection.searching')
                    : translate(locale, 'dashboard.collection.noResults', { query: query.trim() })}
              </p>
            </div>
          ) : (
            Object.entries(groups).map(([group, items]) => (
              <div className="mb-1" key={group}>
                <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                  {group}
                </p>
                {items.map((item) => {
                  itemIndex += 1
                  const index = itemIndex
                  const Icon = isCommandItem(item) ? item.icon : ArrowRight
                  return (
                    <button
                      className={cn(
                        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors',
                        index === active
                          ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-zinc-50'
                          : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-900',
                      )}
                      key={`${item.group}-${item.href}-${item.label}`}
                      onClick={() => onNavigate(item.href)}
                      onMouseEnter={() => setActive(index)}
                      type="button"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
                        <Icon aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{item.label}</span>
                        {item.detail && (
                          <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                            {item.detail}
                          </span>
                        )}
                      </span>
                      {index === active ? (
                        <CornerDownLeft aria-hidden="true" className="h-3.5 w-3.5 text-zinc-400" />
                      ) : (
                        <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 text-zinc-300 dark:text-zinc-600" />
                      )}
                    </button>
                  )
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-zinc-200 px-4 py-2 text-[10px] text-zinc-400 dark:border-zinc-800">
          <span>
            ↑↓ {translate(locale, 'dashboard.shell.navigation').toLowerCase()} · ↵{' '}
            {translate(locale, 'common.detail').toLowerCase()} · esc{' '}
            {translate(locale, 'common.close').toLowerCase()}
          </span>
          <span className="font-medium text-zinc-500 dark:text-zinc-400">{brandName}</span>
        </div>
      </div>
    </div>
  )
}
