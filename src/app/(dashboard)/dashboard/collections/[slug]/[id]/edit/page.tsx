import { notFound } from 'next/navigation'

import { requireInternalUser } from '@/lib/legal/auth'

import { saveDocumentAction } from '../../../../actions'
import { DocumentForm } from '../../../../components/document-form'
import {
  canEdit,
  COLLECTION_META,
  getDocumentFormData,
  getUnifiedDashboardContext,
  isSlugVisible,
  resolveSlug,
} from '../../../../unified-collection-meta'

type Props = { params: Promise<{ slug: string; id: string }> }

export default async function EditDocumentPage({ params }: Props) {
  const { slug: rawSlug, id } = await params
  const slug = resolveSlug(rawSlug)
  if (!slug) notFound()

  const user = await requireInternalUser()
  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)
  if (!canEdit(slug, user, context.tenantID, context.branchID)) notFound()
  if (!isSlugVisible(slug, enabledModules, user, context.tenantID, context.branchID)) notFound()

  const { fields, doc, relationOptions, tenantAccessOptions } = await getDocumentFormData(
    slug,
    id,
    payload,
    user,
    context,
  )
  if (!doc?.id) notFound()

  const meta = COLLECTION_META[slug]

  return (
    <DocumentForm
      fields={fields}
      id={id}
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
