/**
 * Memberi keanggotaan `owner` eksplisit pada tenant normal milik owner PaaS.
 * Superadmin adalah identitas control plane; di workspace ia tetap menjadi
 * anggota seperti user lain.
 *
 * Contoh:
 *   pnpm assign:paas-owner --email=owner@example.com --tenant=oplay-studio
 *
 * Aman dijalankan berulang. Dijalankan lewat `tsx` (bukan `payload run`)
 * karena `payload run` membuang argumen `--email`/`--tenant` sebelum script.
 */
import 'dotenv/config'

import { getPayload } from 'payload'

import config from '../payload.config'
import { relationID } from '../lib/platform/ids'
import { syncMembershipsToUser } from '../lib/platform/membershipMirror'

function arg(name: string): string | null {
  const prefix = `--${name}=`
  const found = process.argv.find((value) => value.startsWith(prefix))
  return found ? found.slice(prefix.length).trim() : null
}

async function main() {
  const email = arg('email')
  const tenantRef = arg('tenant')
  if (!email || !tenantRef) {
    throw new Error('Gunakan --email=<superadmin> --tenant=<id atau slug tenant>.')
  }

  const payload = await getPayload({ config })
  const users = await payload.find({
    collection: 'users',
    where: { and: [{ email: { equals: email.toLowerCase() } }, { role: { equals: 'superadmin' } }] } as never,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const user = users.docs[0]
  if (!user) throw new Error(`Superadmin dengan email ${email} tidak ditemukan.`)

  const tenants = await payload.find({
    collection: 'tenants',
    where: { or: [{ id: { equals: tenantRef } }, { slug: { equals: tenantRef } }] } as never,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const tenant = tenants.docs[0]
  if (!tenant) throw new Error(`Tenant ${tenantRef} tidak ditemukan.`)

  const req = {
    payload,
    user,
    context: { skipAuditLog: false, skipMirrorSync: true },
    headers: new Headers(),
  } as never

  const existing = await payload.find({
    collection: 'tenant-memberships' as never,
    where: {
      and: [
        { user: { equals: String(user.id) } },
        { tenant: { equals: String(tenant.id) } },
        { tenantRole: { equals: 'owner' } },
      ],
    } as never,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  const existingMembership = existing.docs[0] as unknown as { id?: string } | undefined
  let membershipID: string
  if (existingMembership?.id) {
    membershipID = String(existingMembership.id)
    await payload.update({
      collection: 'tenant-memberships' as never,
      id: membershipID,
      data: { status: 'active' } as never,
      depth: 0,
      overrideAccess: true,
      req,
      context: { skipMembershipValidation: true, skipMirrorSync: true } as never,
    })
  } else {
    const created = (await payload.create({
      collection: 'tenant-memberships' as never,
      data: {
        user: String(user.id),
        tenant: String(tenant.id),
        tenantRole: 'owner',
        status: 'active',
        assignedBy: String(user.id),
      } as never,
      depth: 0,
      overrideAccess: true,
      req,
      context: { skipMembershipValidation: true, skipMirrorSync: true } as never,
    })) as unknown as { id: string }
    membershipID = String(created.id)
  }

  await syncMembershipsToUser({ userID: String(user.id), req })

  console.log(
    `Owner PaaS ${email} kini memiliki keanggotaan owner pada tenant ${relationID(tenant.id) ?? tenantRef} (${membershipID}).`,
  )
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
