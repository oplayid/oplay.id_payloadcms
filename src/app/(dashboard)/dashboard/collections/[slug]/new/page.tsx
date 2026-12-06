import { notFound } from 'next/navigation'

import { requireInternalUser } from '@/lib/legal/auth'

import { saveDocumentAction } from '../../../actions'
import { DocumentForm } from '../../../components/document-form'
import {
  canCreate,
  COLLECTION_META,
  getDocumentFormData,
  getUnifiedDashboardContext,
  isSlugVisible,
  resolveSlug,
} from '../../../unified-collection-meta'

export default async function NewDocumentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: rawSlug } = await params
  const slug = resolveSlug(rawSlug)
  if (!slug) notFound()

  const user = await requireInternalUser()
  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)
  if (!canCreate(slug, user, context.tenantID, context.branchID)) notFound()
  if (!isSlugVisible(slug, enabledModules, user, context.tenantID, context.branchID)) notFound()

  const { fields, doc, relationOptions, tenantAccessOptions } = await getDocumentFormData(
    slug,
    null,
    payload,
    user,
    context,
  )
  const meta = COLLECTION_META[slug]

  return (
    <DocumentForm
      fields={fields}
      id={null}
      initialValues={doc}
      listHref={`/dashboard/collections/${slug}`}
      relationOptions={relationOptions}
      saveAction={saveDocumentAction}
      singular={meta.singular}
      slug={slug}
      tenantAccessOptions={tenantAccessOptions}
      timeZone={context.timeZone}
    />
  )
}
