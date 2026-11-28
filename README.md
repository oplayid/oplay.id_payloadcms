# OPLAY.ID

Platform website builder multi-tenant di atas Payload CMS 3 + Next.js 16.
Satu tenant = satu situs. Setiap tenant otomatis mendapat subdomain platform,
boleh tetap diakses lewat subpath, dan dapat menambahkan custom domain klien
yang terverifikasi. Branding tenant dipakai lintas situs publik, login, dan
dashboard (white-label).

## Aturan URL

| Jenis | Contoh | Cara akses |
| --- | --- | --- |
| Platform | `oplay.id`, `oplay.id/profil` | Root domain utama |
| Subpath tenant | `oplay.id/faishal`, `oplay.id/faishal/profil/_detail` | `/<slug>` + halaman nested tenant |
| Subdomain tenant | `faishal.oplay.id`, `faishal.oplay.id/profil/_detail` | Subdomain default dari `slug` |
| Custom domain | `ylbhsikap.or.id`, `ylbhsikap.or.id/profil/_detail` | `customDomains[]` dengan `verified: true` |

Semua bentuk di atas mengarah ke tenant yang sama. Halaman nested memakai `parent`
(nested docs) dan tetap relatif terhadap tenant, bukan terhadap host.

- Bahasa default `id` tidak memakai prefix (`/`, `/profil`).
- Bahasa `en` memakai prefix (`/en`, `/en/profil`).
- Port diabaikan. Prefix `www.` dipertahankan untuk custom domain, sehingga
  `domain.com` dan `www.domain.com` harus didaftarkan/verifikasi terpisah.
- Custom domain hanya melayani publik setelah `verified: true`. Subdomain default
  otomatis berasal dari `slug` tenant (`<slug>.<PLATFORM_DOMAIN>`).
- Host di luar domain platform atau custom domain yang belum terverifikasi
  menghasilkan 404, bukan fallback ke platform.

## Model data

- **Tenants** — akun B2B/B2B2C sekaligus identitas/branding domain milik klien.
  `workspaceCategory` (`platform|law-firm|obh-nonprofit|umkm-catalog|company-profile`)
  memetakan badan hukum (firma/LBH-OBH), badan usaha (UMKM/CV/PT), dan tenant
  `platform` milik perusahaan penyelenggara sendiri (dogfooding, tenant pertama).
  `entityGroup` (`platform|legal-entity|business-entity`) adalah field virtual
  turunan, bukan data yang disimpan. `slug` (handle subpath + subdomain default),
  `type` (`platform|individual|corporate`), `status`, `isRootPlatform`,
  `customDomains[]` (`domain`, `verified`, `isPrimary`), `enabledModules`
  (`web-builder`, `legal-cases`, `ecommerce-catalog`; default `['web-builder']`),
  `branding` (`brandName`, `logoLight`, `logoDark`, `favicon`, `primaryColor`,
  `accentColor`, `hidePlatformCredit`), dan SEO. Untuk tenant dengan modul
  `legal-cases`, `legalOrganizationType` wajib diisi (`lawfirm` atau
  `legal-aid` untuk LBH/OBH) sebelum role utama Legal diberikan. Kategori
  `law-firm`/`obh-nonprofit` mengisinya otomatis dan menolak nilai yang
  bertentangan; badan usaha yang mengaktifkan Legal mengisinya manual. Field
  identitas tenant (`slug`, `type`, `status`, `isRootPlatform`, `customDomains`,
  `enabledModules`, `legalOrganizationType`) hanya bisa diubah superadmin. Field
  `domain`/`hosts[]` legacy dimigrasikan oleh `pnpm migrate:site`.
- **Pages** — halaman per tenant dengan `slug`, `parent` (nested docs),
  `breadcrumbs`, blok kanvas, tema, dan SEO. Publik hanya bisa membaca
  halaman `published`.
- **Users** — `role` adalah identitas platform: `superadmin`, `member`, atau
  `client`. `superadmin` bersifat global dan penuh akses; `member`/`client`
  mendapat kewenangan dari keanggotaan tenant. Role tenant dan role layanan
  disimpan sebagai row field plugin multi-tenant pada `users.tenants[]`:
  `tenantRole` (`owner|branch_manager|member`, `manager` sebagai alias legacy),
  `branch` (wajib satu untuk `branch_manager`), serta `webServiceRole`
  (`none|editor`), `legalServiceRole`, dan `catalogServiceRole`
  (`none|marketing`). `none` berarti tanpa akses. Opsi `legalServiceRole`
  mengikuti `legalOrganizationType`: `lawfirm` memakai
  `none|managing_partner|senior_associate|associate|paralegal|finance|viewer|internship`,
  sedangkan `legal-aid` memakai
  `none|direktur|pengacara_publik|paralegal|bendahara|viewer|administrasi|internship`.
  Padanan lintas kategori: `managing_partner` = `direktur`, `finance` =
  `bendahara`, `senior_associate`/`associate` = `pengacara_publik`, `paralegal`
  sama di kedua kategori. `administrasi` hanya ada di LBH/OBH, melihat seluruh
  klien/perkara dan hanya mengubah penugasan klien/tim. `internship` ada di
  kedua kategori dengan akses baca seluruh agenda persidangan.
  Setiap grant layanan juga punya `webServiceScope` / `legalServiceScope` /
  `catalogServiceScope` (`tenant|branch`) dan field cabang terkait. Grant dari
  superadmin/owner bersifat tenant-wide; grant dari branch_manager hanya pada
  cabangnya. Role padanan manager (`managing_partner`, `direktur`, `editor`,
  `marketing`) otomatis melekat pada baris `owner`/`branch_manager` dan tidak
  boleh ditulis ulang sebagai role staf. Satu tenant hanya boleh memiliki satu
  role aktif per layanan, walaupun dibagi ke beberapa baris cabang.
  Superadmin adalah puncak: hanya ia boleh menetapkan `owner`, mengaktifkan
  modul, memilih kategori organisasi Legal, membuat akun owner, dan berpindah
  tenant. Owner membuat branch_manager/member; branch_manager hanya membuat
  member di cabangnya. Role platform hanya bisa ditulis superadmin. Field lama
  di level user tetap dibaca sebagai fallback sampai
  `pnpm migrate:user-roles` dijalankan.
- **Media** — file upload, discope per tenant oleh plugin multi-tenant.
- **Themes** — preset tema (`default-theme`, `cyber-neon`, dll).

## Dashboard layanan vs Panel Admin

Seluruh input konten/data harian kini ada di satu `/dashboard`. Menu dan kartu
ringkasan hanya menampilkan bagian yang diaktifkan pada **tenant aktif**:

| Grup menu | Modul tenant | Koleksi utama |
| --- | --- | --- |
| Web Builder | `web-builder` | Pages, Posts, Events, Members, Themes, Branches, Media, Guests, Redirects, pengaturan situs/branding |
| Legal Management | `legal-cases` | Matters, Contacts, Dockets, Legal Documents, Tasks, Activities; Keuangan: Invoices, Expenses, Retainer Transactions |
| E-Commerce Katalog | `ecommerce-catalog` | Products, Product Categories, Catalog Inquiries |

Model PaaS-nya tiga lapis: **control plane platform** (superadmin,
`audit-logs`, `impersonation-sessions`), **tenant/account**
(`tenants`, `tenant-memberships`, `service-grants`, `branches`), dan **core
layanan**. Superadmin terlebih dahulu mengaktifkan satu, dua, atau ketiga
layanan lewat `enabledModules` (dan `legalOrganizationType` untuk Legal);
setelah itu tiap layanan punya role sendiri. Role platform
(`superadmin`/`member`/`client`) terpisah dari role tenant
(`owner`/`branch_manager`/`member`) dan role layanan. Superadmin adalah operator
platform, bukan owner implisit di semua tenant: tenant milik sendiri tetap
membutuhkan baris keanggotaan `owner`. Akses support ke tenant lain memakai
`impersonation-sessions` yang dibatasi waktu, maksimal 24 jam, dan diaudit.
Sesi dapat dibatasi `scopes` (`platform`, `web-builder`, `legal-cases`,
`ecommerce-catalog`), sehingga modul di luar scope tetap tidak muncul maupun
bisa diakses. UI-nya ada di `/dashboard/platform/impersonation` (grup **Platform**),
sedangkan API memakai `POST /api/platform/impersonation`, `DELETE`, dan `GET`;
cookie `oplay-impersonation` bersifat httpOnly dan tenant aktifnya ikut ditulis
ke `payload-tenant`. Manager utama
mengelola akun serta role Web Builder, Legal, dan E-Commerce untuk tenantnya
sendiri; manager cabang hanya untuk cabangnya. Role tenant `owner` hanya dapat
diberikan oleh superadmin. Sumber kebenaran wewenang ada di
`tenant-memberships` + `service-grants`. Keduanya memproyeksikan `users.tenants[]`
secara satu arah untuk `multiTenantPlugin` dan JWT; field tersebut bukan jalur
tulis langsung dan akan ditolak oleh field access. Proyeksi bisa dibangun ulang
lewat job `rebuildAccessProjection` atau cron `/api/cron/reconcile-access`.
Karena proyeksi bersifat read-only, field turunannya sengaja tidak memakai
`filterOptions`; pilihan dan validasi wewenang ada pada `tenant-access-editor`
serta hook koleksi kanonik, sehingga simpanan field pengguna lain tidak pernah
diblokir oleh validasi proyeksi lama.
Satu tenant hanya boleh punya satu
role aktif per layanan. Dropdown role dan server action memakai resolver hierarki
yang sama: opsi yang lebih tinggi dari wewenang actor, role layanan pada modul
yang tidak aktif, role legal lintas kategori organisasi, dan role ganda per
tenant/layanan tidak muncul maupun diterima saat disimpan. Menu,
rute, dan akses koleksi juga memakai `enabledModules`, sehingga group yang tidak
aktif tidak bisa dibuka lewat URL langsung atau REST/GraphQL. `finance` /
`bendahara` hanya melihat/mengubah data keuangan; `viewer` bersifat read-only;
`administrasi` hanya menugaskan klien dan tim penanganan perkara; `internship`
hanya melihat kalender/agenda sidang. `themes`, `redirects`, dan perubahan
identitas/`enabledModules`/`legalOrganizationType` tenant tetap khusus
`superadmin`. `/dashboard` adalah satu-satunya dashboard operasional; rute lama
`/workspace`, `/web-dashboard`, dan `/catalog-dashboard` dialihkan permanen ke
`/dashboard`.

`/admin` **hanya untuk `superadmin`** dan berfungsi sebagai backend/platform
management, bukan antarmuka input pengguna biasa. `Users.access.admin` menjadi
otoritas utama; gate login hanya membantu UX. Cookie gate `/admin` terpisah
hanya diterbitkan untuk `superadmin`. Role platform hanya dapat ditulis
`superadmin`; owner/manajer tenant hanya mengelola keanggotaan dan role layanan
tenantnya. `client` diarahkan ke `/portal`,
semua role internal lain (termasuk `superadmin` tanpa redirect khusus) ke
`/dashboard`; superadmin boleh membuka `/admin`, sedangkan role lain yang
mencoba masuk akan dialihkan ke `/dashboard`. Seluruh query Local API di
dashboard memakai `overrideAccess: false`, user yang login, header
`payload-tenant` sesuai tenant aktif, dan locale (`id`/`en`) yang dipilih di
header dashboard. Superadmin tanpa keanggotaan/impersonasi tidak otomatis
mendapat tenant, termasuk di dashboard. REST/GraphQL anonim hanya boleh membaca
`pages`, `posts`, dan `events` yang sudah `published` pada tenant dengan modul
Web Builder aktif; `guests`, data Legal, dan katalog tetap tertutup. Detail,
edit, hapus, dan quick update juga diverifikasi terhadap tenant aktif. Jika host
dikenal tetapi user bukan anggota tenant itu,
seluruh query dashboard diblokir dan tidak jatuh ke tenant pertama.

## MCP (Model Context Protocol)

Plugin `@payloadcms/plugin-mcp` dipasang versi `3.93.0` (mengikuti versi
Payload) dan dikonfigurasikan terpusat di `src/plugins/mcp.ts`. Endpoint HTTP
`POST /api/mcp` melayani klien MCP memakai API key Payload. Ke-28 koleksi proyek
terdaftar: 24 dapat `find`/`create`/`update`, dua koleksi upload (`media`,
`legal-documents`) hanya `find`/`update`, dan dua koleksi append-only
(`audit-logs`, `impersonation-sessions`) hanya `find`. Tool `delete` sengaja
tidak diaktifkan. Akses tetap mengikuti role
platform, role per layanan, `enabledModules` tenant, hook, dan batasan tenant
karena tool bawaan memanggil Local API dengan `overrideAccess: false`.

Kunci dibuat oleh user internal untuk dirinya sendiri melalui grup
**Platform / MCP** di admin (field owner tidak bisa dipindah). Respons `users`
sudah disanitasi untuk hash, salt, dan token. Setiap kunci juga memiliki
checkbox capability sendiri, jadi mengaktifkan koleksi di konfigurasi belum
otomatis memberikannya ke klien.

Variabel opsional:

- `MCP_DISABLED=true` — skema tetap konsisten, endpoint MCP tidak aktif.
- `MCP_VERBOSE_LOGS=true` — log aktivitas MCP lebih detail.

Contoh klien:

```bash
claude mcp add --transport http Payload http://127.0.0.1:3000/api/mcp \
  --header "Authorization: Bearer MCP-USER-API-KEY"
```

## Live preview & draft

1. Pengguna dashboard membuka live preview dari koleksi Pages.
2. URL preview: `/preview?path=...&tenant=...&locale=...`.
3. Route tersebut mewajibkan login dan keanggotaan tenant, lalu mengaktifkan
   `draftMode()` dan redirect ke halaman publik.
4. Halaman publik mengecek ulang user. Cookie draft tanpa login tetap
   menghasilkan 404, sehingga draft tidak pernah bocor ke publik.

## Environment

Gunakan file `.env` (satu sumber untuk development dan production). Variabel utama:

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `DATABASE_URL` | ya | MongoDB connection string |
| `PAYLOAD_SECRET` | ya | Secret acak minimal 32 byte untuk JWT/session |
| `SERVER_URL` | ya (produksi) | Origin root platform runtime (harus origin platform, bukan host tenant) |
| `NEXT_PUBLIC_SERVER_URL` | ya | Harus sama dengan `SERVER_URL` saat runtime/build yang konsisten |
| `PLATFORM_DOMAIN` | ya | Domain root platform (tanpa protokol) |
| `PLATFORM_AUTO_SEED` | tidak | `false` untuk mematikan pembuatan tenant platform otomatis |
| `PLATFORM_TENANT_SLUG` | tidak | Default slug tenant platform awal (`platform` jika tidak di-set) |
| `PLATFORM_NAME` | tidak | Nama tenant/brand root saat auto-seed dan fallback kredit platform |
| `BOOTSTRAP_SUPERADMIN_EMAIL` | tidak | Email admin pertama untuk database kosong; bootstrap hanya jalan sekali |
| `BOOTSTRAP_SUPERADMIN_PASSWORD` | tidak | Password lokal sementara; kosongkan bila login memakai SSO dengan email yang sama |
| `BOOTSTRAP_SUPERADMIN_DISABLED` | tidak | `true` mematikan bootstrap tanpa menghapus env |
| `R2_*` (`R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`) | ya untuk upload object storage | Jika tidak lengkap, upload ke storage S3/R2 tidak aktif sesuai konfigurasi |
| `R2_PUBLIC_URL` | disarankan untuk produksi | Public origin file R2; juga dipakai build untuk `next/image` remote patterns |
| `R2_REGION` | tidak | Region bucket S3/R2 bila penyedia memerlukannya |
| `OIDC_*` | tidak | SSO (jika tidak di-set, SSO non-aktif). `redirect_uri` pusat: `${SERVER_URL}/api/sso/callback` |
| `NEXT_PUBLIC_OIDC_CLIENT_ID` | tidak | Client ID publik untuk tombol SSO di halaman login |
| `SSO_ADOPT_EXISTING` | tidak | `true` mengizinkan SSO mengaitkan identitas ke user yang sudah ada; hanya aktifkan bila verifikasi identik sudah dipastikan |
| `ALLOWED_REDIRECT_HOSTS` | tidak | Daftar host redirect eksternal (kosong = tolak) |
| `ALLOWED_MAP_EMBED_HOSTS` | tidak | Host iframe peta tambahan |
| `TRUST_X_FORWARDED_FOR` | tidak | `true` hanya jika proxy tepercaya menimpa header |
| `CONTENT_CACHE` | tidak | `off` untuk debugging |
| `APP_VERSION` | tidak | Versi untuk `/api/health` |
| `EMAIL_DRIVER` | ya di produksi | `smtp` untuk pengiriman nyata; `console` hanya mencatat log (lokal/CI). Kosong = otomatis `smtp` bila `SMTP_HOST` diisi |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | ya bila `smtp` | Host SMTP, port (`587` STARTTLS atau `465` SMTPS), dan mode TLS |
| `SMTP_USER`, `SMTP_PASSWORD` | tidak | Kredensial SMTP. `SMTP_PASS` juga diterima sebagai alias |
| `SMTP_TLS_REJECT_UNAUTHORIZED` | tidak | `false` hanya untuk certificate self-signed |
| `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME` | disarankan | Identitas default pengirim; fallback ke `no-reply@<PLATFORM_DOMAIN>` |
| `EMAIL_OVERRIDE_RECIPIENT` | tidak | staging: semua email dialihkan ke satu alamat |
| `EMAIL_SKIP_VERIFY` | tidak | `true` (default) agar build tidak membutuhkan koneksi SMTP; pengiriman tetap memakai transport yang sama |
| `CRON_SECRET` | ya bila cron aktif | Bearer token untuk `/api/cron/docket-reminders` dan `/api/cron/reconcile-access` |
| `DOCKET_REMINDER_EMAIL` | tidak | Penerima fallback bila jadwal tidak punya PIC |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | disarankan | Kunci stabil untuk Server Actions saat multi-instance/rolling deploy |
| `MCP_DISABLED`, `MCP_VERBOSE_LOGS` | tidak | `true` untuk mematikan endpoint MCP / memperbanyak log |

`EMAIL_DRIVER=console` **tidak mengirim email**. Di produksi wajib memakai
`smtp`; `/api/health` melaporkan `emailDriver` agar salah konfigurasi cepat
terlihat. Job pengingat sidang tidak menandai `reminderSent` bila SMTP gagal,
jadi akan dicoba ulang pada cron berikutnya. Branding email tenant memakai
`tenants.whiteLabel.email` hanya bila entitlement `customEmailBranding`
diizinkan.

### Admin pertama saat database masih kosong

Untuk instalasi baru, cukup isi env berikut **sebelum restart pertama**:

```env
BOOTSTRAP_SUPERADMIN_EMAIL=admin@example.com
BOOTSTRAP_SUPERADMIN_PASSWORD=<password-sementara>
```

`BOOTSTRAP_SUPERADMIN_PASSWORD` boleh dikosongkan bila SSO/Pocket ID sudah
aktif dan email yang sama dipakai untuk login. Saat `onInit` berjalan, aplikasi
akan:

1. membuat tenant platform bila belum ada,
2. membuat atau mempromosikan email tersebut menjadi `superadmin`,
3. memberi keanggotaan `owner` tenant platform lewat `tenant-memberships`,
4. menulis penanda di global `platform-bootstrap` supaya **tidak terulang**.

Setelah berhasil, login lewat `/login` (bukan langsung `/admin/login`) supaya
cookie admin dibuat, lalu **hapus kedua env bootstrap dari Coolify** dan
restart. Penanda ada di database, jadi bootstrap tidak aktif lagi walaupun env
lupa dihapus. `BOOTSTRAP_SUPERADMIN_DISABLED=true` bisa dipakai untuk mematikan
sementara tanpa menghapus env.

Untuk instalasi yang sudah punya user, bootstrap tidak dipakai. Promosikan
lewat CLI yang punya akses database:

```bash
pnpm promote:superadmin --email=admin@example.com
pnpm assign:paas-owner --email=admin@example.com --tenant=oplay
```

Setelah mengubah model RBAC, jalankan sekali:

```bash
pnpm migrate:user-roles
```

Script ini mengisi `users.tenants[].tenantRole` dan role layanan dari field
legacy, memetakan tenant Legal lama ke kategori organisasinya, membersihkan role
padanan manager dari baris staf, serta menyederhanakan role platform lama
menjadi `member`.

Setelah itu, bangun lapisan PaaS (tanpa billing) dengan:

```bash
pnpm migrate:paas-schema
```

Script ini mengisi `tenants.entitlements` dengan nilai default yang membuka
fitur lama, lalu membangun `tenant-memberships` dan `service-grants` dari
`users.tenants[]`. Keduanya aman dijalankan berulang.

Berikan keanggotaan `owner` eksplisit pada tenant normal milik owner PaaS:

```bash
pnpm assign:paas-owner --email=owner@example.com --tenant=slug-tenant
```

Perintah ini idempoten dan tetap menyinkronkan `users.tenants[]`. Tenant root
platform tetap dipakai untuk branding/domain utama, bukan sebagai pengganti
keanggotaan owner.

Fitur white-label lanjutan (login, email, dukungan, zona waktu) ada di
`tenants.whiteLabel`. Fitur sensitif—custom domain, sembunyi kredit platform,
custom CSS/JS, dan branding email—dikunci oleh `tenants.entitlements` yang
hanya bisa diubah superadmin. Paket/billing sengaja belum dimodelkan.

Profil anggota hanya muncul di website/publik REST bila `showOnWebsite` aktif
dan statusnya `published`; email, telepon, alamat, dan relasi akun pengguna
tidak dikirim ke pembaca anonim. Token sesi impersonasi hanya dikirim lewat
cookie httpOnly `oplay-impersonation`, bukan body respons.

## Pengembangan

```bash
pnpm install
pnpm dev
pnpm lint
pnpm exec tsc --noEmit
pnpm test:int
pnpm test:e2e
pnpm build
```

`pnpm test:e2e` menyalakan `pnpm dev` otomatis bila belum ada server di
`http://localhost:3000`. Spesifikasi `platform-rbac.e2e.spec.ts` membuat
tenant/user fixture sendiri dengan slug dan email unik, lalu membersihkannya
di `afterAll`. Pastikan `DATABASE_URL` dan `PAYLOAD_SECRET` tersedia untuk
proses Playwright.

## Deploy (ringkas)

- Build image via CI/Docker menggunakan env build-args yang dibutuhkan (`NEXT_PUBLIC_SERVER_URL`, `R2_PUBLIC_URL` bila dipakai).
- Set `SERVER_URL` dan `NEXT_PUBLIC_SERVER_URL` ke origin root platform yang sama, `EMAIL_DRIVER=smtp`, dan seluruh kredensial SMTP.
- Jalankan migrasi/seed script dari environment yang memiliki akses ke DB dan repo sesuai kebutuhan operasi (lihat script di `src/scripts`): `pnpm promote:superadmin --email=...`, `pnpm fix:tenant-indexes`, `pnpm migrate:user-roles`, `pnpm migrate:paas-schema`, lalu `pnpm assign:paas-owner --email=... --tenant=...`. `fix:tenant-indexes` wajib bila database masih memiliki index unik lama pada `customDomains.domain`; tanpa itu tenant baru tanpa custom domain ditolak.
- Pasang cron dengan `Authorization: Bearer $CRON_SECRET` ke `/api/cron/docket-reminders` dan `/api/cron/reconcile-access`. Tanpa SMTP, job pertama hanya mencatat peringatan dan tidak menandai pengingat sebagai terkirim. Job kedua meng-antrekan pembangunan ulang proyeksi akses pengguna dari `tenant-memberships` + `service-grants`.
- Cek `/api/health`; pastikan `emailDriver` bernilai `smtp` di produksi.
- CI menjalankan lint, tsc, integration test, build, dan Playwright (Chromium) dengan `EMAIL_DRIVER=console`.

Build produksi memakai `output: 'standalone'`.

### Image Docker

- GitHub Actions membangun dua target dari `Dockerfile`:
  - `runner` → image web produksi (default di Coolify).
  - `ops` → image untuk migrasi/seed, di-tag `ops-<sha>` dan `ops-main`; `ops-v1.0.0` hanya ada setelah tag rilis dibuat.
- `PAYLOAD_SECRET`, `DATABASE_URL`, dan `SERVER_URL` di Dockerfile hanya placeholder saat build. **Jangan** mengirim secret produksi sebagai build-arg; suntikkan lewat environment variables Coolify saat runtime.
- `NEXT_PUBLIC_SERVER_URL` dan `R2_PUBLIC_URL` di-inline saat build. Set keduanya sebagai GitHub Repository Variables (`Settings → Secrets and variables → Variables`) sebelum membuat tag rilis.
- Untuk host ARM64, set GitHub Repository Variable `DOCKER_PLATFORMS=linux/amd64,linux/arm64`.
- Jalankan job operasional dari image `ops`, misalnya:

```sh
docker run --rm --env-file .env <ghcr-image:ops-main> pnpm run migrate:paas-schema
```

Ganti `migrate:paas-schema` dengan script lain yang dibutuhkan (`fix:tenant-indexes`, `migrate:user-roles`, `assign:paas-owner`, `promote:superadmin`, `seed:templates`).

### Kontrak 3 core

- `src/platform/services/*` berisi manifest Web Builder, Legal Management, dan E-Commerce Katalog. `src/payload.config.ts` hanya merakit koleksi dari manifest; slug yang digate `enabledModules` juga berasal dari registry yang sama.
- Koleksi lintas layanan dilarang saling mengimpor. Aturan ini ditegakkan oleh ESLint dan `tests/int/service-boundaries.int.spec.ts`.
- Data publik lintas layanan lewat `src/platform/bridges/*` (DTO eksplisit) dan invalidasi cache lewat `src/platform/events.ts`; blok Web Builder tidak mengakses koleksi Legal/E-Commerce secara langsung.
- `componentRegistryMeta.ts` adalah satu-satunya daftar tipe/varian blok. Peta komponen server dan klien diturunkan dari metadata itu.
- `react-hooks/set-state-in-effect` dan `react-hooks/exhaustive-deps` adalah error, jadi pola hook berisiko tidak boleh masuk lagi.

Versi paket sementara adalah `1.0.0-rc.0`. Tag dan GitHub Release `v1.0.0` baru dibuat setelah smoke staging selesai (OIDC nyata, SMTP, R2, custom domain, migrasi, cron, backup/rollback, dan monitoring).

### Lokalisasi teks

- Field dokumen memakai fitur `localization` bawaan Payload (`id` default, `en`, `fallback: true`) di `src/payload.config.ts`. Tandai field konten dengan `localized: true` hanya bila isinya memang diterjemahkan.
- Label antarmuka Payload memakai `admin.i18n` dengan `fallbackLanguage: 'id'` dan objek label `{ id, en }` (lihat `src/i18n/adminGroups.ts`).
- String UI React, pesan email, dan pesan API berada di katalog aplikasi `src/i18n/messages/{id,en}.ts` dengan namespace `common`, `webbuilder`, `legal`, `ecommerce`, `email`, `errors`, dan `admin`.
- `translate(locale, key, variables)` mengambil teks dari katalog, mengganti variabel `{nama}`, dan selalu jatuh ke `id` untuk locale yang tidak dikenal.
- `tests/int/i18n.int.spec.ts` memastikan kunci `id` dan `en` selalu identik. Identifier seperti slug, SKU, kode status, nomor perkara, dan ID tenant tidak diterjemahkan.
