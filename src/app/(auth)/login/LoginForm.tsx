'use client'

import { ArrowLeft, LockKeyhole, Mail } from 'lucide-react'
import Link from 'next/link'
import { useActionState } from 'react'

import { loginAction, type LoginState } from './actions'

import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import TenantLogo from '@/components/ui/TenantLogo'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import PocketIDButton from '@/components/admin/PocketIDButton'
import type { TenantBranding } from '@/lib/webbuilder/tenantBranding'

type LoginFormProps = {
  initialError?: string
  redirectTo?: string | null
  branding: TenantBranding
}

export default function LoginForm({ initialError = '', redirectTo, branding }: LoginFormProps) {
  const [state, formAction, isPending] = useActionState<LoginState, FormData>(loginAction, {
    error: initialError,
  })

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10 dark:bg-zinc-950">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(24,24,27,0.06),transparent_45%)] dark:bg-[radial-gradient(circle_at_top,rgba(250,250,250,0.05),transparent_45%)]"
      />
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>

      <div className="relative w-full max-w-105">
        <div className="mb-6 flex items-center gap-3">
          <TenantLogo
            branding={branding}
            className="h-10 w-10 shrink-0 rounded-xl ring-1 ring-zinc-200 dark:ring-zinc-800"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              {branding.brandName}
            </p>
            <p className="text-[10px] font-medium uppercase tracking-widest text-zinc-400">
              Ruang kerja tim
            </p>
          </div>
        </div>

        <Card className="overflow-hidden shadow-none">
          <div className="h-0.5 app-brand-rule" />
          <CardHeader className="space-y-1.5 pb-4">
            <CardTitle className="text-xl tracking-tight">Masuk ke ruang kerja</CardTitle>
            <CardDescription>Gunakan akun tim atau SSO untuk melanjutkan.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form action={formAction} className="space-y-4">
              {redirectTo ? <input name="redirect" type="hidden" value={redirectTo} /> : null}

              <div className="space-y-1.5">
                <Label
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  htmlFor="field-email"
                >
                  Email
                </Label>
                <div className="relative">
                  <Mail
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                    strokeWidth={1.75}
                  />
                  <Input
                    autoComplete="email"
                    className="pl-9"
                    id="field-email"
                    name="email"
                    placeholder="nama@perusahaan.com"
                    required
                    type="email"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  htmlFor="field-password"
                >
                  Kata sandi
                </Label>
                <div className="relative">
                  <LockKeyhole
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                    strokeWidth={1.75}
                  />
                  <Input
                    autoComplete="current-password"
                    className="pl-9"
                    id="field-password"
                    name="password"
                    placeholder="Masukkan kata sandi"
                    required
                    type="password"
                  />
                </div>
              </div>

              {state.error && (
                <p
                  aria-live="polite"
                  className="rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                  role="alert"
                >
                  {state.error}
                </p>
              )}

              <Button className="w-full" disabled={isPending} type="submit">
                {isPending ? 'Memeriksa…' : 'Masuk'}
              </Button>
            </form>

            <div className="relative">
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-1/2 border-t border-zinc-200 dark:border-zinc-800"
              />
              <div className="relative flex justify-center">
                <span className="bg-white px-2 text-[10px] font-medium uppercase tracking-widest text-zinc-400 dark:bg-[#111113]">
                  atau
                </span>
              </div>
            </div>

            <PocketIDButton />

            <div className="border-t border-zinc-200 pt-4 text-center dark:border-zinc-800">
              <Link
                className="app-focus-ring inline-flex items-center gap-1.5 rounded text-xs text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-50"
                href="/"
              >
                <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
                Kembali ke beranda
              </Link>
            </div>

            {!branding.hidePlatformCredit && (
              <p className="text-center text-[10px] text-zinc-400">
                Ditenagai oleh {branding.platformName}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  )
}
