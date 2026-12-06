import { notFound } from 'next/navigation'

import { translate } from '@/i18n/messages'
import { requireInternalUser } from '@/lib/legal/auth'

import { saveDocumentAction } from '../actions'
import { DocumentForm } from '../components/document-form'
import {
  canEdit,
  getDocumentFormData,
  getUnifiedDashboardContext,
  isSlugVisible,
} from '../unified-collection-meta'

export default async function DashboardSiteSettingsPage() {
  const user = await requireInternalUser()
  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)
  if (
    !isSlugVisible('tenants', enabledModules, user, context.tenantID, context.branchID) ||
    !canEdit('tenants', user, context.tenantID, context.branchID)
  ) {
    notFound()
  }

  if (!context.tenantID) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        {translate(context.locale, 'dashboard.siteSettings.noTenant')}
      </div>
    )
  }

  const { fields, doc, relationOptions } = await getDocumentFormData(
    'tenants',
    context.tenantID,
    payload,
    user,
    context,
  )
  if (!doc?.id) notFound()

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {translate(context.locale, 'dashboard.nav.items.siteSettings')}
        </h1>
        <p className="mt-1 text-muted-foreground">
          {translate(context.locale, 'dashboard.siteSettings.description')}
        </p>
      </div>
      <DocumentForm
        fields={fields as any}
        id={context.tenantID}
        initialValues={doc}
        listHref="/dashboard"
        relationOptions={relationOptions}
        redirectHref="/dashboard/site-settings"
        saveAction={saveDocumentAction}
        singular={translate(context.locale, 'dashboard.nav.items.siteSettings')}
        slug="tenants"
        timeZone={context.timeZone}
      />
    </div>
  )
}
