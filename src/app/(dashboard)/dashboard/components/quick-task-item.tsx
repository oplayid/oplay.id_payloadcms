'use client'

import { Check, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'

import { quickUpdateAction } from '../actions'
import { useToast } from './toast'

export function QuickTaskItem({
  id,
  title,
  matter,
  dueDate,
  done,
}: {
  id: string
  title: string
  matter: string
  dueDate: string
  done: boolean
}) {
  const router = useRouter()
  const locale = useAppLocale()
  const { notify } = useToast()
  const [busy, setBusy] = useState(false)
  const [complete, setComplete] = useState(done)

  async function toggle() {
    setBusy(true)
    const result = await quickUpdateAction('tasks', id, 'status', complete ? 'todo' : 'done')
    setBusy(false)
    if (!result.ok) {
      notify(result.error, 'error')
      return
    }
    setComplete(!complete)
    notify(
      translate(locale, complete ? 'dashboard.home.tasks.markedTodo' : 'dashboard.home.tasks.markedDone'),
    )
    router.refresh()
  }

  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <button
        aria-label={translate(locale, complete ? 'dashboard.home.tasks.markTodo' : 'dashboard.home.tasks.markDone')}
        className={`app-focus-ring mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
          complete
            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
            : 'border-zinc-300 bg-white hover:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-zinc-100'
        }`}
        disabled={busy}
        onClick={toggle}
        type="button"
      >
        {busy ? (
          <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin" />
        ) : complete ? (
          <Check aria-hidden="true" className="h-3 w-3" />
        ) : null}
      </button>
      <div className="min-w-0 flex-1">
        <Link
          className={`text-sm font-medium hover:underline ${complete ? 'text-zinc-400 line-through' : ''}`}
          href={`/dashboard/collections/tasks/${id}`}
        >
          {title}
        </Link>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{matter}</p>
      </div>
      <span className="shrink-0 text-xs text-muted-foreground">{dueDate}</span>
    </li>
  )
}
