import type { CollectionBeforeChangeHook } from 'payload'

type RelationshipId = string | number | { id?: string | number } | null | undefined

const getRelationshipId = (value: RelationshipId): string | number | undefined => {
  if (!value) {
    return undefined
  }

  if (typeof value === 'object') {
    return value.id ?? undefined
  }

  return value
}

/**
 * Locks the hourly rate that was effective when an activity was created.
 *
 * Future changes to `users.hourlyRate` must not rewrite historical
 * timesheet / invoice amounts, so updates keep the stored `appliedRate`.
 */
export const lockActivityRate: CollectionBeforeChangeHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation === 'create') {
    const userId = getRelationshipId(data.user as RelationshipId) ?? getRelationshipId(req.user?.id)

    if (userId !== undefined) {
      const user = await req.payload.findByID({
        collection: 'users',
        id: userId,
        depth: 0,
        overrideAccess: true,
        req,
      })

      const hourlyRate = (user as unknown as { hourlyRate?: unknown } | null)?.hourlyRate
      data.appliedRate = Number(hourlyRate ?? 0)
    } else {
      data.appliedRate = 0
    }

    return data
  }

  if (operation === 'update') {
    const originalRate = (originalDoc as { appliedRate?: number } | undefined)?.appliedRate

    if (originalRate !== undefined) {
      data.appliedRate = originalRate
    }
  }

  return data
}
