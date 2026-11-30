'use client'

import { ArrowRight, Search, ShieldCheck } from 'lucide-react'
import Link from 'next/link'
import { useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import { statusLabel } from '@/lib/legal/formatters'

type Match = Record<string, any>

function text(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value)
}

function asMatches(value: unknown): Match[] {
  if (!Array.isArray(value)) return []
  return value.map((entry) =>
    entry !== null && typeof entry === 'object' ? (entry as Match) : { value: entry },
  )
}

function matchTitle(match: Match, index: number, locale: ReturnType<typeof useAppLocale>): string {
  const matter = match.matter && typeof match.matter === 'object'
    ? (match.matter as Match)
    : match

  return text(matter.title ?? matter.matterNumber ?? match.reason ?? match.value)
    || translate(locale, 'dashboard.conflict.matterFallback', { number: index + 1 })
}

function matchDetail(match: Match): string {
  const matter = match.matter && typeof match.matter === 'object'
    ? (match.matter as Match)
    : match

  return text(
    matter.caseRegisterNumber
      ?? matter.client?.fullName
      ?? match.description
      ?? match.reason
      ?? match.type,
  )
}

export function ConflictCheckView() {
  const locale = useAppLocale()
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<Match[]>([])
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const keyword = query.trim()
    if (!keyword) return

    setIsLoading(true)
    setError('')
    setHasSearched(false)

    try {
      const response = await fetch('/api/matters/conflict-check', {
        body: JSON.stringify({
          clientName: keyword,
          matterTitle: keyword,
          name: keyword,
          opposingPartyNames: [keyword],
          partyName: keyword,
          query: keyword,
        }),
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      })

      if (response.status === 401 || response.status === 403) {
        setError(translate(locale, 'dashboard.conflict.sessionExpired'))
        return
      }

      if (!response.ok) {
        throw new Error(translate(locale, 'dashboard.conflict.failed'))
      }

      const data = await response.json().catch(() => ({}))
      const rawMatches = Array.isArray(data)
        ? data
        : data?.matches ?? data?.results ?? data?.conflicts ?? []

      setMatches(asMatches(rawMatches))
      setHasSearched(true)
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : translate(locale, 'dashboard.conflict.failed'),
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section>
        <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
          {translate(locale, 'dashboard.nav.groups.summary')}
        </p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight">
          {translate(locale, 'dashboard.conflict.title')}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {translate(locale, 'dashboard.conflict.subtitle')}
        </p>
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck aria-hidden="true" className="h-5 w-5 text-primary" />
            {translate(locale, 'dashboard.conflict.partySearchTitle')}
          </CardTitle>
          <CardDescription>
            {translate(locale, 'dashboard.conflict.subtitle')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="space-y-2">
              <Label htmlFor="party-name">{translate(locale, 'dashboard.conflict.clientName')}</Label>
              <Input
                id="party-name"
                onChange={(event) => setQuery(event.target.value)}
                placeholder={translate(locale, 'dashboard.conflict.clientPlaceholder')}
                value={query}
              />
            </div>
            {error && (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
            <Button disabled={isLoading || !query.trim()} type="submit">
              <Search aria-hidden="true" className="h-4 w-4" />
              {translate(locale, isLoading ? 'dashboard.conflict.checking' : 'dashboard.conflict.check')}
            </Button>
          </form>
        </CardContent>
      </Card>

      {hasSearched && (
        <Card>
          <CardHeader>
            <CardTitle>{translate(locale, 'dashboard.conflict.resultTitle')}</CardTitle>
            <CardDescription>
              {matches.length === 0
                ? translate(locale, 'dashboard.conflict.noMatch')
                : translate(locale, 'dashboard.conflict.found', { count: matches.length })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {matches.length === 0 ? (
              <div className="flex items-center gap-2 rounded-md bg-emerald-50 px-3 py-3 text-sm text-emerald-800">
                <ShieldCheck aria-hidden="true" className="h-4 w-4" />
                {translate(locale, 'dashboard.conflict.noMatch')}
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {matches.map((match, index) => {
                  const matter = match.matter && typeof match.matter === 'object'
                    ? (match.matter as Match)
                    : match
                  const detail = matchDetail(match)

                  return (
                    <li className="py-3 first:pt-0 last:pb-0" key={`${matchTitle(match, index, locale)}-${index}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium">{matchTitle(match, index, locale)}</p>
                        {matter.status && (
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                            {statusLabel(text(matter.status), locale)}
                          </span>
                        )}
                      </div>
                      {detail && <p className="mt-1 text-sm text-muted-foreground">{detail}</p>}
                      {matter.id && (
                        <Link
                          className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                          href={`/dashboard/collections/matters/${matter.id}`}
                        >
                          {translate(locale, 'dashboard.conflict.viewMatter')}{' '}
                          <ArrowRight aria-hidden="true" className="h-3 w-3" />
                        </Link>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
