'use client'

import { CalendarDays, ChevronLeft, ChevronRight, Clock3, MapPin } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useMemo, useState, useTransition } from 'react'

import { Button } from '@/components/ui/Button'
import { getMessages, translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import { dateKeyInTimezone, normalizeTimezone } from '@/lib/datetime'
import { badgeTone } from '@/lib/legal/dashboard'
import { cn } from '@/lib/legal/utils'

export type CalendarEvent = {
  href: string
  id: string
  location: string
  matter: string
  time: string
  title: string
  type: string
  typeLabel: string
}

export function CalendarView({
  events,
  month,
  timeZone,
  today,
}: {
  events: CalendarEvent[]
  month: string
  timeZone?: string
  today: string
}) {
  const router = useRouter()
  const locale = useAppLocale()
  const dayNames = getMessages(locale).dashboard.calendar.dayNames
  const dateLocale = locale === 'en' ? 'en-US' : 'id-ID'
  const zone = normalizeTimezone(timeZone)
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()
  const [selected, setSelected] = useState(today.slice(0, 10))

  const { cells, label } = useMemo(() => {
    const [year, monthNumber] = month.split('-').map(Number)
    const first = new Date(Date.UTC(year, monthNumber - 1, 1))
    const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
    const offset = (first.getUTCDay() + 6) % 7 // Senin sebagai hari pertama
    const result: Array<number | null> = [...Array(offset).fill(null)]
    for (let day = 1; day <= daysInMonth; day += 1) result.push(day)
    while (result.length % 7 !== 0) result.push(null)

    return {
      cells: result,
      label: new Intl.DateTimeFormat(dateLocale, {
        month: 'long',
        timeZone: 'UTC',
        year: 'numeric',
      }).format(first),
    }
  }, [dateLocale, month])

  const byDay = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {}
    for (const event of events) {
      const day = dateKeyInTimezone(event.time, zone)
      if (!day) continue
      map[day] = [...(map[day] ?? []), event]
    }
    return map
  }, [events, zone])

  const selectedEvents = byDay[selected] ?? []

  function changeMonth(delta: number) {
    const [year, monthNumber] = month.split('-').map(Number)
    const next = new Date(Date.UTC(year, monthNumber - 1 + delta, 1))
    const nextKey = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`
    setSelected(nextKey === today.slice(0, 7) ? today.slice(0, 10) : `${nextKey}-01`)
    startTransition(() => router.replace(`${pathname}?month=${nextKey}`))
  }

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
            {translate(locale, 'legal.groups.operations')}
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">
            {translate(locale, 'dashboard.nav.items.calendar')}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {translate(locale, 'dashboard.calendar.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button disabled={pending} onClick={() => changeMonth(-1)} size="sm" variant="outline">
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
          </Button>
          <span className={cn('min-w-40 text-center text-sm font-semibold capitalize', pending && 'opacity-60')}>
            {label}
          </span>
          <Button disabled={pending} onClick={() => changeMonth(1)} size="sm" variant="outline">
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </Button>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className={cn('overflow-hidden rounded-xl border border-border bg-white shadow-sm', pending && 'opacity-70')}>
          <div className="grid grid-cols-7 border-b border-border bg-muted/50">
            {dayNames.map((name) => (
              <div className="px-2 py-2 text-center text-xs font-semibold text-muted-foreground" key={name}>
                {name}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {cells.map((day, index) => {
              if (day === null) return <div className="min-h-24 border-b border-r border-border bg-muted/20" key={`empty-${index}`} />
              const key = `${month}-${String(day).padStart(2, '0')}`
              const dayEvents = byDay[key] ?? []
              const isToday = key === today.slice(0, 10)
              const isSelected = key === selected
              return (
                <button
                  className={cn(
                    'min-h-24 border-b border-r border-border p-1.5 text-left align-top transition-colors hover:bg-blue-50/60',
                    isSelected && 'bg-blue-50 ring-1 ring-inset ring-blue-300',
                  )}
                  key={key}
                  onClick={() => setSelected(key)}
                  type="button"
                >
                  <span
                    className={cn(
                      'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium',
                      isToday ? 'bg-blue-600 text-white' : 'text-slate-700',
                    )}
                  >
                    {day}
                  </span>
                  <div className="mt-1 space-y-1">
                    {dayEvents.slice(0, 2).map((event) => (
                      <p className="truncate rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700" key={event.id}>
                        {event.title}
                      </p>
                    ))}
                    {dayEvents.length > 2 && (
                      <p className="px-1.5 text-[10px] font-medium text-blue-600">
                        {translate(locale, 'dashboard.calendar.moreEvents', {
                          count: dayEvents.length - 2,
                        })}
                      </p>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
              {translate(locale, 'dashboard.calendar.selectedSchedule')}
            </p>
            <h3 className="mt-1 text-lg font-semibold capitalize">
              {new Date(`${selected}T00:00:00Z`).toLocaleDateString(dateLocale, {
                day: 'numeric',
                month: 'long',
                timeZone: 'UTC',
                year: 'numeric',
                weekday: 'long',
              })}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {selectedEvents.length === 0
                ? translate(locale, 'dashboard.collection.noEvents')
                : translate(locale, 'dashboard.calendar.eventsScheduled', {
                    count: selectedEvents.length,
                  })}
            </p>
          </div>

          {selectedEvents.length > 0 && (
            <ul className="space-y-3">
              {selectedEvents.map((event) => (
                <li className="rounded-xl border border-border bg-white p-4 shadow-sm" key={event.id}>
                  <div className="flex items-start justify-between gap-2">
                    <Link className="text-sm font-semibold hover:text-primary" href={event.href}>
                      {event.title}
                    </Link>
                    <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-medium ring-1', badgeTone(event.type))}>
                      {event.typeLabel}
                    </span>
                  </div>
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Clock3 aria-hidden="true" className="h-3.5 w-3.5" />
                    {event.time
                      ? new Date(event.time).toLocaleTimeString(dateLocale, {
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: zone,
                        })
                      : translate(locale, 'dashboard.collection.timeUnset')}
                  </p>
                  {event.matter !== '—' && (
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <CalendarDays aria-hidden="true" className="h-3.5 w-3.5" />
                      {event.matter}
                    </p>
                  )}
                  {event.location && event.location !== '—' && (
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin aria-hidden="true" className="h-3.5 w-3.5" />
                      {event.location}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
