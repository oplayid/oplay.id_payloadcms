'use client'

import { Moon, Sun } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'

import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import { cn } from '@/lib/legal/utils'

const STORAGE_KEY = 'oplay-theme'

function subscribeTheme(onStoreChange: () => void): () => void {
  const observer = new MutationObserver(onStoreChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  })
  return () => observer.disconnect()
}

function readDark(): boolean {
  return document.documentElement.classList.contains('dark')
}

export function ThemeToggle({ className }: { className?: string }) {
  const locale = useAppLocale()
  const [override, setOverride] = useState<boolean | null>(null)
  const storedDark = useSyncExternalStore(subscribeTheme, readDark, () => false)
  const dark = override ?? storedDark

  function toggle() {
    const next = !dark
    document.documentElement.classList.toggle('dark', next)
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'dark' : 'light')
    } catch {
      // localStorage bisa diblokir; preferensi tetap berlaku untuk sesi ini.
    }
    setOverride(next)
  }

  return (
    <button
      aria-label={translate(locale, dark ? 'common.theme.useLight' : 'common.theme.useDark')}
      className={cn(
        'app-focus-ring inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50',
        className,
      )}
      onClick={toggle}
      title={translate(locale, dark ? 'common.theme.light' : 'common.theme.dark')}
      type="button"
    >
      {dark ? (
        <Sun aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
      ) : (
        <Moon aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
      )}
    </button>
  )
}

export { STORAGE_KEY as THEME_STORAGE_KEY }
