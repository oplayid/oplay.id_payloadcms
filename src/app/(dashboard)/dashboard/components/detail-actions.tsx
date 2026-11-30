'use client'

import { Check, KeyRound, Loader2, Pencil, ShieldOff, Trash2, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { Button } from '@/components/ui/Button'
import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import { cn } from '@/lib/legal/utils'

import {
  deleteDocumentsAction,
  quickUpdateAction,
  revokePortalAccessAction,
  sendPortalAccessAction,
} from '../actions'
import { useToast } from './toast'

export function DetailActions({
  approvalField,
  approvalStatus,
  canDelete,
  canEdit,
  id,
  listHref,
  portalAccess,
  slug,
}: {
  approvalField: 'approvalStatus' | null
  approvalStatus?: string
  canDelete: boolean
  canEdit: boolean
  id: string
  listHref: string
  portalAccess?: { activeCount: number; canManage: boolean }
  slug: string
}) {
  const router = useRouter()
  const locale = useAppLocale()
  const { notify } = useToast()
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function approve(value: string) {
    setBusy(true)
    const result = await quickUpdateAction(slug, id, 'approvalStatus', value)
    setBusy(false)
    if (!result.ok) {
      notify(result.error, 'error')
      return
    }
    notify(translate(locale, value === 'approved' ? 'common.approved' : 'common.rejected'))
    router.refresh()
  }

  async function remove() {
    setBusy(true)
    const result = await deleteDocumentsAction(slug, [id])
    setBusy(false)
    if (!result.ok) {
      notify(result.error, 'error')
      return
    }
    notify(translate(locale, 'common.deleted'))
    router.push(listHref)
    router.refresh()
  }

  async function sendPortalAccess() {
    setBusy(true)
    const result = await sendPortalAccessAction(id)
    setBusy(false)
    if (!result.ok) {
      notify(result.error, 'error')
      return
    }
    notify(translate(locale, 'dashboard.detail.portalAccess'))
    router.refresh()
  }

  async function revokePortalAccess() {
    setBusy(true)
    const result = await revokePortalAccessAction(id)
    setBusy(false)
    if (!result.ok) {
      notify(result.error, 'error')
      return
    }
    notify(
      result.message ||
        translate(locale, 'errors.dashboard.portalRevoked', {
          count: portalAccess?.activeCount ?? 1,
        }),
    )
    router.refresh()
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {approvalField && approvalStatus === 'submitted' && (
          <>
            <Button disabled={busy} onClick={() => approve('approved')} size="sm">
              {busy ? <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" /> : <Check aria-hidden="true" className="h-3.5 w-3.5" />}
              {translate(locale, 'common.approved')}
            </Button>
            <Button disabled={busy} onClick={() => approve('rejected')} size="sm" variant="outline">
              <X aria-hidden="true" className="h-3.5 w-3.5" />
              {translate(locale, 'common.rejected')}
            </Button>
          </>
        )}
        {portalAccess?.canManage && (
          <>
            <Button disabled={busy} onClick={sendPortalAccess} size="sm">
              <KeyRound aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
              {translate(locale, 'dashboard.detail.portalAccess')}
            </Button>
            {portalAccess.activeCount > 0 && (
              <Button disabled={busy} onClick={revokePortalAccess} size="sm" variant="outline">
                <ShieldOff aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                {translate(locale, 'dashboard.detail.revoke')} ({portalAccess.activeCount})
              </Button>
            )}
          </>
        )}
        {canEdit && (
          <Link className={cn('inline-flex h-9 items-center rounded-md border border-input px-3 text-sm font-medium hover:bg-muted')} href={`${listHref}/${id}/edit`}>
            <Pencil aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
            {translate(locale, 'dashboard.detail.editData')}
          </Link>
        )}
        {canDelete && (
          <Button disabled={busy} onClick={() => setConfirmDelete(true)} size="sm" variant="destructive">
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
            {translate(locale, 'common.delete')}
          </Button>
        )}
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-zinc-950/40 px-4 backdrop-blur-sm">
          <button aria-label={translate(locale, 'common.cancel')} className="absolute inset-0" onClick={() => setConfirmDelete(false)} type="button" />
          <div className="relative w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-[#111113]">
            <h3 className="text-lg font-semibold">{translate(locale, 'dashboard.collection.confirmDelete')}</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {translate(locale, 'dashboard.detail.deleteNote')}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button onClick={() => setConfirmDelete(false)} variant="outline">
                {translate(locale, 'common.cancel')}
              </Button>
              <Button disabled={busy} onClick={remove} variant="destructive">
                {busy && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
                {translate(locale, 'common.delete')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
