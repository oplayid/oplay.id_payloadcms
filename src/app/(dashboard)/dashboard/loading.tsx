import { translate } from '@/i18n/messages'
import { getServerAppLocale } from '@/lib/serverLocale'

function Block({ className }: { className?: string }) {
  return <div className={`app-skeleton rounded-lg ${className ?? ''}`} />
}

export default async function DashboardLoading() {
  const locale = await getServerAppLocale()

  return (
    <div aria-busy="true" className="space-y-4" role="status">
      <span className="sr-only">{translate(locale, 'dashboard.shell.loadingWorkspace')}</span>

      <div className="flex items-end justify-between gap-4 py-2">
        <div className="space-y-2">
          <Block className="h-3 w-40" />
          <Block className="h-7 w-64" />
          <Block className="h-3 w-80" />
        </div>
        <Block className="h-9 w-52" />
      </div>

      <section aria-label={translate(locale, 'dashboard.home.aria.loadingIndicators')} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]" key={item}>
            <div className="flex items-center justify-between">
              <Block className="h-3 w-24" />
              <Block className="h-8 w-8" />
            </div>
            <Block className="mt-4 h-8 w-20" />
            <Block className="mt-2 h-3 w-32" />
          </div>
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
          <Block className="h-4 w-40" />
          <div className="mt-5 space-y-3">
            {[0, 1, 2, 3, 4].map((item) => (
              <Block className="h-10 w-full" key={item} />
            ))}
          </div>
        </div>
        <div className="space-y-4">
          <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
            <Block className="h-4 w-32" />
            <div className="mt-4 grid grid-cols-2 gap-2">
              {[0, 1, 2, 3].map((item) => (
                <Block className="h-9" key={item} />
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
            <Block className="h-4 w-36" />
            <div className="mt-4 space-y-3">
              {[0, 1, 2].map((item) => (
                <Block className="h-8 w-full" key={item} />
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
