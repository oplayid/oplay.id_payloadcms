import { notFound } from 'next/navigation'

import { canAccessService, isLegalInternRole } from '@/access/legal/roles'
import { translate } from '@/i18n/messages'
import {
  resolveTenantTimezone,
  startOfMonthInTimezone,
  startOfNextMonthInTimezone,
  todayKeyInTimezone,
} from '@/lib/datetime'
import { getPayloadClient, requireInternalUser } from '@/lib/legal/auth'
import { relationLabel } from '@/lib/legal/dashboard'
import { statusLabel } from '@/lib/legal/formatters'

import {
  getUnifiedDashboardContext,
  isSlugVisible,
  unifiedScopeWhere,
} from '../unified-collection-meta'
import { CalendarView, type CalendarEvent } from '../components/calendar-view'

type Props = { searchParams: Promise<{ month?: string | string[] }> }

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

export default async function CalendarPage({ searchParams }: Props) {
  const user = await requireInternalUser()
  const { context, enabledModules, tenant } = await getUnifiedDashboardContext(user)
  const timeZone = resolveTenantTimezone(tenant)
  const canViewCalendar =
    canAccessService(user, 'legal-cases', context.tenantID, context.branchID) ||
    isLegalInternRole(user, context.tenantID, context.branchID)
  if (
    !canViewCalendar ||
    !isSlugVisible('dockets', enabledModules, user, context.tenantID, context.branchID)
  ) {
    notFound()
  }

  const payload = await getPayloadClient()
  const now = new Date()
  const today = todayKeyInTimezone(timeZone, now)
  const requested = first((await searchParams).month)
  const month = /^\d{4}-\d{2}$/.test(requested) ? requested : today.slice(0, 7)

  const [year, monthNumber] = month.split('-').map(Number)
  const from = startOfMonthInTimezone(year, monthNumber, timeZone)
  const to = startOfNextMonthInTimezone(year, monthNumber, timeZone)

  const result = await payload.find({
    collection: 'dockets',
    depth: 1,
    limit: 500,
    locale: context.locale,
    overrideAccess: false,
    req: context.req,
    sort: 'startDateTime',
    user,
    where: unifiedScopeWhere(
      'dockets',
      {
        startDateTime: {
          greater_than_equal: from.toISOString(),
          less_than: to.toISOString(),
        },
      },
      context,
      user,
    ),
  })

  const events: CalendarEvent[] = (result?.docs ?? []).map((docket: Record<string, any>) => ({
    href: `/dashboard/collections/dockets/${docket.id}`,
    id: String(docket.id),
    location: String(docket.location ?? ''),
    matter: relationLabel(docket.matter),
    time: String(docket.startDateTime ?? ''),
    title: String(docket.title ?? translate(context.locale, 'dashboard.calendar.eventFallback')),
    type: String(docket.eventType ?? ''),
    typeLabel: statusLabel(String(docket.eventType ?? ''), context.locale),
  }))

  return (
    <CalendarView
      events={events}
      month={month}
      timeZone={timeZone}
      today={today}
    />
  )
}
