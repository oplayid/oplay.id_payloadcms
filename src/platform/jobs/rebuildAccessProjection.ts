import type { TaskConfig } from 'payload'

import { syncMembershipsToUser } from '@/lib/platform/membershipMirror'

/**
 * Proyeksi `users.tenants[]` dapat dibangun ulang kapan saja dari sumber
 * kebenaran. Job ini dipakai oleh cron dan oleh operator saat perlu
 * rekonsiliasi, tanpa membuka jalur tulis langsung ke mirror.
 */
export const rebuildAccessProjectionTask = {
  slug: 'rebuildAccessProjection',
  label: 'Bangun ulang proyeksi akses pengguna',
  retries: 2,
  inputSchema: [
    {
      name: 'userId',
      type: 'text',
      label: 'ID pengguna (kosong = semua pengguna)',
    },
  ],
  outputSchema: [
    {
      name: 'usersProcessed',
      type: 'number',
      label: 'Jumlah pengguna yang diproses',
    },
  ],
  handler: async ({ input, req }) => {
    const userID =
      typeof input?.userId === 'string' && input.userId.trim() ? input.userId.trim() : null

    const result = await req.payload.find({
      collection: 'users',
      ...(userID ? { where: { id: { equals: userID } } as never } : {}),
      limit: 0,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })

    for (const user of result.docs) {
      await syncMembershipsToUser({ userID: String(user.id), req })
    }

    return {
      state: 'succeeded' as const,
      output: { usersProcessed: result.docs.length },
    }
  },
} as TaskConfig<'rebuildAccessProjection'>
