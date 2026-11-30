/**
 * Memberi keanggotaan `owner` eksplisit pada tenant.
 *
 * Actor selalu superadmin; target boleh akun internal `member` (owner tenant
 * klien) atau `superadmin` (owner tenant root/internal). Akun `client` portal
 * tidak boleh menjadi owner workspace.
 *
 * Contoh:
 *   pnpm assign:saas-owner --email=owner@klien-a.example --tenant=klien-a --by=admin@example.com
 *   pnpm assign:saas-owner --email=admin@example.com --tenant=platform
 *
 * Aman dijalankan berulang. Dijalankan lewat `tsx` (bukan `payload run`)
 * karena `payload run` membuang argumen `--email`/`--tenant` sebelum script.
 */
import 'dotenv/config'

import { getPayload } from 'payload'

import config from '../payload.config'
import { assignTenantOwner } from '../lib/platform/assignOwner'

function arg(name: string): string | null {
  const prefix = `--${name}=`
  const found = process.argv.find((value) => value.startsWith(prefix))
  return found ? found.slice(prefix.length).trim() : null
}

async function main() {
  const email = arg('email')
  const tenantRef = arg('tenant')
  const actorEmail = arg('by') ?? arg('actor')
  if (!email || !tenantRef) {
    throw new Error(
      'Gunakan --email=<owner> --tenant=<id atau slug> [--by=<superadmin>].',
    )
  }

  const payload = await getPayload({ config })
  const result = await assignTenantOwner({
    payload,
    email,
    tenantRef,
    actorEmail,
  })

  console.log(
    `Owner ${result.role} ${email} kini memiliki keanggotaan owner pada tenant ${tenantRef} (${result.membershipID}); dicatat oleh superadmin ${result.actorID}.`,
  )
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
