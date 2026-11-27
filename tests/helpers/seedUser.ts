import { getPayload } from 'payload'

import type { User } from '../../src/payload-types.js'
import config from '../../src/payload.config.js'

export const superadminUser = {
  email: 'superadmin-test@payloadcms.com',
  password: 'test',
  role: 'superadmin' as const,
}

export const memberUser = {
  email: 'member-test@payloadcms.com',
  password: 'test',
  role: 'member' as const,
}

/** Backwards-compatible alias used by older tests. */
export const testUser = superadminUser

type TestUserData = Pick<User, 'email' | 'role'> & { password: string }

export async function seedTestUser(user: TestUserData = superadminUser): Promise<void> {
  const payload = await getPayload({ config })

  await payload.delete({
    collection: 'users',
    where: { email: { equals: user.email } },
  })

  await payload.create({
    collection: 'users',
    data: user,
  })
}

export async function cleanupTestUser(user: TestUserData = superadminUser): Promise<void> {
  const payload = await getPayload({ config })

  await payload.delete({
    collection: 'users',
    where: { email: { equals: user.email } },
  })
}

export async function cleanupTestUsers(): Promise<void> {
  await cleanupTestUser(superadminUser)
  await cleanupTestUser(memberUser)
}
