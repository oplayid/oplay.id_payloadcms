import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionSlug,
  PayloadRequest,
  RequestContext,
} from 'payload'

const TRANSACTIONS_SLUG = 'retainer-transactions' as CollectionSlug
const MATTERS_SLUG = 'matters' as CollectionSlug

type TransactionRecord = {
  transactionType?: unknown
  amount?: unknown
}

/** Accepts both an unpopulated relationship ID and a populated matter document. */
const matterIdFrom = (value: unknown): string | null => {
  if (value === null || value === undefined) {
    return null
  }
  if (typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    return id === null || id === undefined ? null : String(id)
  }
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value)
  }
  return null
}

const toAmount = (value: unknown): number => {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

const recomputeMatterBalance = async (
  matterId: string,
  req: PayloadRequest,
  context: RequestContext,
): Promise<void> => {
  if (context?.skipRetainerSync === true) {
    return
  }

  const { docs } = await req.payload.find({
    collection: TRANSACTIONS_SLUG,
    where: { matter: { equals: matterId } },
    limit: 1000,
    depth: 0,
    overrideAccess: true,
    req,
  })

  let balance = 0
  for (const doc of docs) {
    const transaction = doc as TransactionRecord
    const amount = toAmount(transaction.amount)
    switch (transaction.transactionType) {
      case 'deposit':
        balance += amount
        break
      case 'deduction':
      case 'refund':
        balance -= amount
        break
      default:
        break
    }
  }

  balance = Math.round((balance + Number.EPSILON) * 100) / 100

  await req.payload.update({
    collection: MATTERS_SLUG,
    id: matterId,
    data: { retainerBalance: balance } as never,
    overrideAccess: true,
    req,
    context: { ...context, skipRetainerSync: true },
  })
}

const uniqueMatterIds = (values: unknown[]): string[] =>
  Array.from(
    new Set(
      values
        .map(matterIdFrom)
        .filter((id): id is string => id !== null),
    ),
  )

export const updateRetainerBalance: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  req,
  context,
}) => {
  if (context?.skipRetainerSync === true) {
    return doc
  }

  const matterIds = uniqueMatterIds([doc?.matter, previousDoc?.matter])
  for (const matterId of matterIds) {
    await recomputeMatterBalance(matterId, req, context)
  }

  return doc
}

/** Keeps the ledger-derived balance correct after a transaction is removed. */
export const updateRetainerBalanceAfterDelete: CollectionAfterDeleteHook = async ({
  doc,
  req,
  context,
}) => {
  if (context?.skipRetainerSync === true) {
    return doc
  }

  const matterId = matterIdFrom(doc?.matter)
  if (matterId) {
    await recomputeMatterBalance(matterId, req, context)
  }

  return doc
}
