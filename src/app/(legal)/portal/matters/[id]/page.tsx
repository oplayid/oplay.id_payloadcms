import { ArrowLeft, Download, FileText } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { getClientProfileId } from '@/access/legal/roles'
import { getPayloadClient, requireClientUser } from '@/lib/legal/auth'
import {
  formatDateID,
  formatDateTimeID,
  formatIDR,
  matterTypeLabel,
  practiceAreaLabel,
  statusLabel,
} from '@/lib/legal/formatters'

type Doc = Record<string, any>

function text(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value)
}

function relationId(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return text(value)
  if (value && typeof value === 'object') {
    return text((value as Doc).id)
  }
  return ''
}

function asDocs(value: unknown): Doc[] {
  return Array.isArray(value) ? (value as Doc[]) : []
}

function EmptyState({ children }: { children: string }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>
}

const documentCategoryLabels: Record<string, string> = {
  power_of_attorney: 'Surat Kuasa',
  pleading: 'Surat Plaidoi',
  evidence: 'Bukti',
  court_decision: 'Putusan Pengadilan',
  contract: 'Kontrak',
  correspondence: 'Korespondensi',
}

export default async function MatterDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const user = await requireClientUser()
  const payload = await getPayloadClient()
  const clientProfileId = relationId(getClientProfileId(user as any))

  let matter: Doc | null = null
  try {
    matter = await payload.findByID({
      collection: 'matters',
      depth: 1,
      id,
      overrideAccess: false,
      user,
    })
  } catch {
    notFound()
  }

  if (!matter || !clientProfileId || relationId(matter.client) !== clientProfileId) {
    notFound()
  }

  const [docketsResult, documentsResult, invoicesResult] = await Promise.all([
    payload.find({
      collection: 'dockets',
      depth: 1,
      limit: 50,
      overrideAccess: false,
      sort: 'startDateTime',
      user,
      where: { matter: { equals: id } },
    }),
    payload.find({
      collection: 'legal-documents',
      depth: 1,
      limit: 50,
      overrideAccess: false,
      sort: '-createdAt',
      user,
      where: {
        and: [
          { matter: { equals: id } },
          { isSharedWithClient: { equals: true } },
        ],
      },
    }),
    payload.find({
      collection: 'invoices',
      depth: 1,
      limit: 50,
      overrideAccess: false,
      sort: '-issueDate',
      user,
      where: {
        and: [
          { matter: { equals: id } },
          { status: { not_equals: 'draft' } },
        ],
      },
    }),
  ])

  const timeline = asDocs(matter.timelineUpdates)
    .filter((update) => update.isVisibleToClient === true)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
  const dockets = asDocs(docketsResult?.docs)
  const documents = asDocs(documentsResult?.docs)
  const invoices = asDocs(invoicesResult?.docs)

  return (
    <div className="space-y-8">
      <div>
        <Link
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          href="/portal"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Kembali ke ringkasan
        </Link>
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-primary">{text(matter.matterNumber)}</p>
            <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">{text(matter.title)}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {matterTypeLabel(matter.matterType)} · {practiceAreaLabel(matter.practiceArea)}
            </p>
          </div>
          <span className="rounded-full bg-secondary px-3 py-1 text-sm font-medium text-secondary-foreground">
            {statusLabel(matter.status)}
          </span>
        </div>
      </div>

      {matter.courtDetails && typeof matter.courtDetails === 'object' && (
        <Card>
          <CardHeader>
            <CardTitle>Rincian perkara</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <p className="text-muted-foreground">Pengadilan</p>
              <p className="font-medium">{text((matter.courtDetails as Doc).courtName) || '—'}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Nomor register</p>
              <p className="font-medium">
                {text((matter.courtDetails as Doc).caseRegisterNumber) || '—'}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Tahap saat ini</p>
              <p className="font-medium">{text((matter.courtDetails as Doc).currentStage) || '—'}</p>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Kronologi perkara</CardTitle>
          <CardDescription>Informasi progres yang dibagikan oleh tim hukum.</CardDescription>
        </CardHeader>
        <CardContent>
          {timeline.length === 0 ? (
            <EmptyState>Belum ada pembaruan progres yang dapat ditampilkan.</EmptyState>
          ) : (
            <ol className="space-y-5 border-l border-border pl-5">
              {timeline.map((update, index) => (
                <li className="relative" key={`${update.date}-${index}`}>
                  <span className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                  <p className="text-xs font-medium text-muted-foreground">
                    {formatDateID(update.date)}
                  </p>
                  <p className="mt-1 font-medium">{text(update.title)}</p>
                  {text(update.description) && (
                    <p className="mt-1 text-sm text-muted-foreground">{text(update.description)}</p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Jadwal sidang & tenggat</CardTitle>
          </CardHeader>
          <CardContent>
            {dockets.length === 0 ? (
              <EmptyState>Belum ada jadwal untuk perkara ini.</EmptyState>
            ) : (
              <ul className="divide-y divide-border">
                {dockets.map((docket) => (
                  <li className="py-3 first:pt-0 last:pb-0" key={docket.id}>
                    <p className="font-medium">{text(docket.title)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTimeID(docket.startDateTime)} · {statusLabel(docket.eventType)}
                    </p>
                    {text(docket.location) && (
                      <p className="mt-1 text-xs text-muted-foreground">{text(docket.location)}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Dokumen bersama</CardTitle>
            <CardDescription>Berkas yang dibagikan tim hukum kepada Anda.</CardDescription>
          </CardHeader>
          <CardContent>
            {documents.length === 0 ? (
              <EmptyState>Belum ada dokumen yang dibagikan.</EmptyState>
            ) : (
              <ul className="divide-y divide-border">
                {documents.map((document) => (
                  <li
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    key={document.id}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {text(document.filename || document.documentNumber) || 'Dokumen'}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {documentCategoryLabels[text(document.documentCategory)]
                          ?? text(document.documentCategory)}
                      </p>
                    </div>
                    {text(document.url) && (
                      <a
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted"
                        href={text(document.url)}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        <Download aria-hidden="true" className="h-3.5 w-3.5" />
                        Unduh
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Tagihan perkara</CardTitle>
          <CardDescription>Tagihan yang sudah diterbitkan (draf tidak ditampilkan).</CardDescription>
        </CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <EmptyState>Belum ada tagihan untuk perkara ini.</EmptyState>
          ) : (
            <ul className="divide-y divide-border">
              {invoices.map((invoice) => (
                <li
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  key={invoice.id}
                >
                  <div>
                    <p className="flex items-center gap-2 font-medium">
                      <FileText aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                      {text(invoice.invoiceNumber)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Jatuh tempo {formatDateID(invoice.dueDate)} · {statusLabel(invoice.status)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium">{formatIDR(invoice.balanceDue)}</p>
                    <p className="text-xs text-muted-foreground">
                      Total {formatIDR(invoice.totalAmount)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
