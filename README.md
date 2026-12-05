# OPLAY.ID

Aplikasi SaaS website builder multi-tenant di atas Payload CMS 3 + Next.js 16.
Istilah SaaS menggantikan PaaS untuk positioning produk. Nilai tersimpan seperti
`workspaceCategory: 'platform'` sengaja tidak diubah agar data produksi tetap
kompatibel.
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
| Dashboard universal | `oplay.id/dashboard`, `faishal.oplay.id/dashboard` | Operasional Legal + E-Commerce, butuh sesi/RBAC |
| Katalog publik E-Commerce | `faishal.oplay.id/ecommerce` | Proyeksi publik, detail via `?product=<slug>` |
| Portal klien Legal | `faishal.oplay.id/portal` | Private/token-based, bukan halaman publik |
| Acara publik | `faishal.oplay.id/acara/<slug-acara>` | Halaman ringkas (tanggal, lokasi, rundown); tanpa rekening/kontak |
| Undangan publik | `faishal.oplay.id/undangan/umum/<slug-acara>` | Tanpa record tamu; hanya bila `allowPublicInvitation` aktif |
| Undangan tamu | `faishal.oplay.id/undangan/<nama>-<kode>` | Link pribadi per tamu; sumber nama & RSVP |
| Link tamu lama | `faishal.oplay.id/undangan?to=<nama\|kode>` | 308 ke link kanonik; 404 bila nama ambigu |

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
  `branding` (`brandName`, `logoLight`, `logoDark`, `favicon`,
  `hidePlatformCredit`), `themePreset` (relasi ke `themes`), dan SEO. Warna,
  font, dan effect hanya didefinisikan di koleksi `themes`; tenant memilih tema,
  bukan menginput warna manual. Untuk tenant dengan modul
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
  `branch` (wajib satu untuk `branch_manager`), serta `legalServiceRole` untuk
  staf Legal. `none` berarti tanpa akses. Opsi `legalServiceRole`
  mengikuti `legalOrganizationType`: `lawfirm` memakai
  `none|managing_partner|senior_associate|associate|paralegal|finance|viewer|internship`,
  sedangkan `legal-aid` memakai
  `none|direktur|pengacara_publik|paralegal|bendahara|viewer|administrasi|internship`.
  Padanan lintas kategori: `managing_partner` = `direktur`, `finance` =
  `bendahara`, `senior_associate`/`associate` = `pengacara_publik`, `paralegal`
  sama di kedua kategori. `administrasi` hanya ada di LBH/OBH, melihat seluruh
  klien/perkara dan hanya mengubah penugasan klien/tim. `internship` ada di
  kedua kategori dengan akses baca seluruh agenda persidangan.
  Grant Legal juga punya `legalServiceScope` (`tenant|branch`) dan field cabang
  terkait. Grant dari superadmin/owner bersifat tenant-wide; grant dari
  branch_manager hanya pada cabangnya. Role padanan manager (`managing_partner`,
  `direktur`) otomatis melekat pada baris `owner`/`branch_manager` dan tidak
  boleh ditulis ulang sebagai role staf. Satu tenant hanya boleh memiliki satu
  role aktif per layanan, walaupun dibagi ke beberapa baris cabang.
  **Web Builder dan E-Commerce tidak punya peran staf/field grant.** Akses
  keduanya langsung melekat pada `tenantRole`: `owner` mengelola seluruh tenant,
  `branch_manager` hanya cabangnya, sedangkan `member` tidak mendapat akses
  operasional. `enabledModules` tetap menentukan modul mana yang tampil dan
  bisa dipakai. Superadmin tidak otomatis menjadi pengelola tenant: ia tetap
  memerlukan keanggotaan `owner`/`branch_manager` (atau sesi impersonasi) untuk
  mengelola Web/Katalog di tenant tersebut. Superadmin adalah puncak: hanya ia
  boleh menetapkan `owner`, mengaktifkan modul, memilih kategori organisasi
  Legal, membuat akun owner, dan berpindah tenant. Owner membuat
  branch_manager/member; branch_manager hanya membuat member di cabangnya.
  Role platform hanya bisa ditulis superadmin.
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

Model SaaS-nya tiga lapis: **control plane platform** (superadmin,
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
ke `payload-tenant`.

Tenant juga membentuk hierarki struktural lewat `tenants.parent`: root/platform
adalah akar, tenant lain otomatis menjadi child root bila tidak menentukan
induk, dan `ancestorIDs` adalah turunan yang diperbarui otomatis. Model utamanya
datar—root dengan klien sebagai child langsung; tenant klien tidak boleh
membuat tenant tengah, dan root tidak boleh dihapus. Relasi ini hanya untuk
governance—`workspaceCategory` tetap satu-satunya klasifikasi jenis workspace,
dan `branches` tetap sub-filter di dalam satu tenant. Owner tenant induk melihat
daftar child beserta agregat di `/dashboard`, tetapi hierarki **tidak** membuka
dokumen layanan child; akses penuh tetap memakai
`tenant-memberships`/`service-grants` atau impersonasi yang diaudit. Induk tidak
boleh diri sendiri, descendant, atau tenant root; pemindahan induk merawat ulang
`ancestorIDs` descendant. Manager utama
mengelola akun, keanggotaan `owner`/`branch_manager`, dan role staf Legal untuk
tenantnya sendiri; manager cabang hanya untuk cabangnya. Akses Web
Builder/E-Commerce sudah mengikuti peran pengelola tersebut. Role tenant `owner` hanya dapat
diberikan oleh superadmin. Pemilik platform adalah `superadmin` + `owner` di
root; owner klien adalah user internal `member` + `tenantRole: 'owner'`; staf
klien adalah `member` + grant layanan; klien perkara tidak memerlukan dokumen
`users`. Sumber kebenaran wewenang ada di
`tenant-memberships` + `service-grants`. Keduanya memproyeksikan `users.tenants[]`
secara satu arah untuk `multiTenantPlugin` dan JWT; field tersebut bukan jalur
tulis langsung dan akan ditolak oleh field access. Proyeksi bisa dibangun ulang
lewat job `rebuildAccessProjection` atau cron `/api/cron/reconcile-access`.
Karena proyeksi bersifat read-only, field turunannya sengaja tidak memakai
`filterOptions`; pilihan dan validasi wewenang ada pada `tenant-access-editor`
serta hook koleksi kanonik, sehingga simpanan field pengguna lain tidak pernah
diblokir oleh validasi proyeksi lama.
Satu tenant hanya boleh punya satu
role staf Legal aktif. Dropdown role dan server action memakai resolver hierarki
yang sama: opsi yang lebih tinggi dari wewenang actor, role untuk modul yang
tidak aktif, role legal lintas kategori organisasi, dan role ganda per tenant
tidak muncul maupun diterima saat disimpan. Web/Katalog tidak punya role staf
yang dipilih. Menu,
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
`pages` dan `posts` yang sudah `published` pada tenant dengan modul Web Builder
aktif, `members` dan `branches` yang `showOnWebsite: true`, serta `products` yang
`showOnWebsite: true` bila modul E-Commerce aktif. `guests` tidak tersedia lewat
REST/GraphQL anonim—detail undangan (alamat, kontak, rekening) hanya dibuka lewat
kunci tamu. `events` hanya terbuka lewat halaman `/acara/<slug>` yang dirender
server tanpa field rekening/kontak, dan `/undangan/umum/<slug>` bila
`allowPublicInvitation` dicentang (tanpa data tamu, RSVP dinonaktifkan). Tenant
publik untuk pembaca anonim ditentukan
hanya dari `Host`, bukan header `payload-tenant`; tenant yang tidak bisa
di-resolve ditolak. Draft dan konten non-publik tidak terbaca; Live Preview juga
mensyaratkan peran `owner`/`branch_manager` Web Builder pada tenant/cabang tersebut
(cakupan cabang harus membawa cabang yang sama), bukan sekadar keanggotaan. Data Legal tetap
tertutup. Detail,
edit, hapus, dan quick update juga diverifikasi terhadap tenant aktif. Jika host
dikenal tetapi user bukan anggota tenant itu,
seluruh query dashboard diblokir dan tidak jatuh ke tenant pertama.

### Akses portal klien tanpa akun platform

Klien yang belum memiliki akun `users` dapat diberi akses sementara **per
perkara** dari halaman detail `matters` di `/dashboard` lewat tombol **Kirim
akses portal**. Sistem membuat dokumen `legal-portal-grants` berisi hash token
(plaintext tidak disimpan), mengirim magic link sekali pakai ke email klien
yang terdaftar pada perkara, lalu menukarnya menjadi cookie sesi httpOnly
`oplay-portal-session`. Cookie ini divalidasi ulang ke grant pada setiap request
dan tidak membuat dokumen `users`.

Status perkara yang boleh mengakses portal adalah semua status **kecuali
`archived`**. Saat perkara diarsipkan (atau dihapus), hook mencabut seluruh
grant terkait dan query portal juga menyaring `status != archived`; membuka
kembali perkara tidak mengaktifkan grant lama. Akses dapat dicabut lebih awal
lewat tombol **Cabut akses** pada detail perkara. Token email berlaku 7 hari,
hanya disimpan sebagai hash, klaimnya bersifat atomik (sekali pakai walau ada
request paralel), dan TTL tidak bisa diperpanjang lewat REST/GraphQL. Peran yang
dipakai sesi ini adalah `client` sintetis dengan `clientProfile` dan cakupan
`matterID`; halaman `/portal/matters/[id]` membatasi data ke satu perkara.
Penerbitan, penukaran, dan pencabutan grant dicatat di `audit-logs`.
REST/GraphQL **tidak** mengenali cookie portal, jadi klien grant-only bersifat
fail-closed pada API publik; seluruh permintaan data lewat jalur portal memakai
wrapper Local API dengan user sintetis. Akun klien lama
(`users.role = 'client'`) terus didukung berdampingan, tetapi tidak terikat
grant per perkara.

## MCP (Model Context Protocol)

Plugin `@payloadcms/plugin-mcp` dipasang versi `3.93.0` (mengikuti versi
Payload) dan dikonfigurasikan terpusat di `src/plugins/mcp.ts`. Endpoint HTTP
`POST /api/mcp` melayani klien MCP memakai API key Payload. Ke-29 koleksi proyek
terdaftar: 24 dapat `find`/`create`/`update`, dua koleksi upload (`media`,
`legal-documents`) hanya `find`/`update`, dan tiga koleksi append-only
(`audit-logs`, `impersonation-sessions`, `legal-portal-grants`) hanya `find`.
Tool `delete` sengaja
tidak diaktifkan. Akses tetap mengikuti role
platform, role per layanan, `enabledModules` tenant, hook, dan batasan tenant
karena tool bawaan memanggil Local API dengan `overrideAccess: false`.

Kunci dibuat oleh user internal untuk dirinya sendiri melalui grup
**Platform / MCP** di admin (field owner tidak bisa dipindah). Respons `users`
sudah disanitasi untuk hash, salt, token, dan `tokenHash` grant portal. Setiap kunci juga memiliki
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
| `NEXT_PUBLIC_OIDC_CLIENT_ID` | tidak | Fallback client ID untuk SSO; `OIDC_CLIENT_ID` dan nama ini dibaca oleh satu helper yang sama di bootstrap, `/start`, dan `/callback` |
| `SSO_ADOPT_EXISTING` | tidak | `true` mengizinkan SSO merotasi password user lokal yang sudah ada; tetap memerlukan email terverifikasi dari IdP |
| `SSO_ADOPT_PRIVILEGED` | tidak | `true` diperlukan bila akun yang diadopsi ber-role `superadmin`; default `false` |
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
pnpm assign:saas-owner --email=admin@example.com --tenant=oplay
```

Setelah mengubah model RBAC, jalankan sekali:

```bash
pnpm migrate:user-roles
```

Script ini mengisi `users.tenants[].tenantRole` dan role layanan dari field
legacy, memetakan tenant Legal lama ke kategori organisasinya, membersihkan role
padanan manager dari baris staf, serta menyederhanakan role platform lama
menjadi `member`.

Setelah itu, bangun lapisan SaaS (tanpa billing) dengan:

```bash
pnpm migrate:saas-schema
```

Script ini mengisi `tenants.entitlements` dengan nilai default yang membuka
fitur lama, menyusun `tenants.parent`/`ancestorIDs` dengan root platform sebagai
akar, lalu membangun `tenant-memberships` dan `service-grants` dari
`users.tenants[]`. Semua langkah aman dijalankan berulang.

Berikan keanggotaan `owner` eksplisit. Target owner klien adalah user internal
ber-role `member`; actor penetapnya tetap superadmin (default `BOOTSTRAP_SUPERADMIN_EMAIL`
atau superadmin pertama, bisa ditentukan dengan `--by`). Akun `client` portal
ditolak.

```bash
# Owner platform/root: superadmin + owner di root
pnpm assign:saas-owner --email=admin@example.com --tenant=oplay

# Owner klien: member + owner di child tenant
pnpm assign:saas-owner --email=owner@klien.example --tenant=klien-a --by=admin@example.com
```

Staf klien tetap `member` + `tenantRole member`/`branch_manager`; grant layanan
hanya untuk Legal, sedangkan Web/Katalog mengikuti peran pengelola. Klien
perkara tidak dibuat sebagai dokumen `users`. Nama lama
`migrate:paas-schema` dan `assign:paas-owner` tetap tersedia sebagai alias,
sehingga perintah lama tidak putus.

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

`pnpm test:int` berjalan tanpa koneksi database. Satu test integrasi database
di `api.int.spec.ts` hanya aktif bila `RUN_DB_TESTS=true`, supaya suite tetap
stabil saat layanan MongoDB tidak tersedia.

`pnpm test:e2e` menyalakan `pnpm dev` otomatis bila belum ada server di
`http://localhost:3000`. Spesifikasi `platform-rbac.e2e.spec.ts` membuat
tenant/user fixture sendiri dengan slug dan email unik, lalu membersihkannya
di `afterAll`. Pastikan `DATABASE_URL` dan `PAYLOAD_SECRET` tersedia untuk
proses Playwright.

## Deploy (ringkas)

- Build image via CI/Docker menggunakan env build-args yang dibutuhkan (`NEXT_PUBLIC_SERVER_URL`, `R2_PUBLIC_URL` bila dipakai).
- Set `SERVER_URL` dan `NEXT_PUBLIC_SERVER_URL` ke origin root platform yang sama, `EMAIL_DRIVER=smtp`, dan seluruh kredensial SMTP.
- Jalankan migrasi/seed script dari environment yang memiliki akses ke DB dan repo sesuai kebutuhan operasi (lihat script di `src/scripts`): `pnpm promote:superadmin --email=...`, `pnpm fix:tenant-indexes`, `pnpm migrate:user-roles`, `pnpm migrate:saas-schema`, lalu `pnpm assign:saas-owner --email=... --tenant=...`. `fix:tenant-indexes` wajib bila database masih memiliki index unik lama pada `customDomains.domain`; tanpa itu tenant baru tanpa custom domain ditolak.
- Pasang cron dengan `Authorization: Bearer $CRON_SECRET` ke `/api/cron/docket-reminders` dan `/api/cron/reconcile-access`. Perbandingan secret memakai `timingSafeEqual`. Tanpa SMTP, job pertama hanya mencatat peringatan dan tidak menandai pengingat sebagai terkirim. Job kedua meng-antrekan pembangunan ulang proyeksi akses pengguna dari `tenant-memberships` + `service-grants`. Endpoint jobs bawaan `/api/payload-jobs/*` juga dibatasi: hanya superadmin di luar impersonasi scoped atau cron dengan secret yang boleh menjalankan, mengantrekan, dan membatalkan job.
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
docker run --rm --env-file .env <ghcr-image:ops-main> pnpm run migrate:saas-schema
```

Ganti `migrate:saas-schema` dengan script lain yang dibutuhkan (`fix:tenant-indexes`, `migrate:user-roles`, `assign:saas-owner`, `promote:superadmin`, `seed:templates`). Nama `migrate:paas-schema` dan `assign:paas-owner` tetap bekerja sebagai alias.

### Kontrak 3 core

- `src/platform/services/*` berisi manifest Web Builder, Legal Management, dan E-Commerce Katalog. `src/payload.config.ts` hanya merakit koleksi dari manifest; slug yang digate `enabledModules` juga berasal dari registry yang sama.
- Koleksi lintas layanan dilarang saling mengimpor. Aturan ini ditegakkan oleh ESLint dan `tests/int/service-boundaries.int.spec.ts`.
- Data publik lintas layanan lewat `src/platform/bridges/*` (DTO eksplisit) dan invalidasi cache lewat `src/platform/events.ts`; blok Web Builder tidak mengakses koleksi Legal/E-Commerce secara langsung.
- `componentRegistryMeta.ts` adalah satu-satunya daftar tipe/varian blok. Peta komponen server dan klien diturunkan dari metadata itu.
- `react-hooks/set-state-in-effect` dan `react-hooks/exhaustive-deps` adalah error, jadi pola hook berisiko tidak boleh masuk lagi.

#### Pemisahan permukaan layanan

- **Legal bersifat 100% private.** Satu-satunya antarmuka operasional adalah `/dashboard`. Portal klien di `/portal` juga private/token-based. Jangan membuat `/laporan`, namespace `legal.public.*`, `src/components/legal/public/**`, atau `src/lib/legal/publicViews.ts`. Blok Web Builder yang sudah ada tidak diubah dalam kontrak ini.
- **E-Commerce punya dua permukaan.** Pengelolaan tetap di `/dashboard`; proyeksi publik ada di grup `(public-services)` sebagai `/ecommerce`. Detail produk memakai drawer shareable `?product=<slug>` pada halaman yang sama, bukan route bertingkat. Hanya produk `showOnWebsite: true` yang boleh tampil.
- **Reuse mengikuti lapisan.** `src/components/public/**` berisi komponen generik (shell, header, filter, empty state, badge, pagination, list). `src/lib/public/**` berisi view model dan resolver tenant berbasis Host. Adapter khusus layanan ada di `src/lib/ecommerce/publicViews.ts`; bridge `src/platform/bridges/*` tetap menjadi satu-satunya jalan baca data publik lintas core.
- Tenant publik selalu diresolusi dari `Host`, bukan cookie/header tenant. Modul `ecommerce-catalog` harus aktif (atau tenant root platform); host tanpa tenant aktif menampilkan pesan "ruang kerja tidak ditemukan", bukan fallback data tenant lain.
- Fitur Legal baru mengikuti urutan `collection → access → metadata → katalog → helper → hook/endpoint → test` dan tetap masuk `/dashboard`. Guard [`tests/int/i18n-hardcoded.int.spec.ts`](tests/int/i18n-hardcoded.int.spec.ts) menolak route publik Legal, namespace/helper publik Legal, impor Legal dari komponen publik, dan route detail produk bertingkat.

Versi paket sementara adalah `1.0.0-rc.0`. Tag dan GitHub Release `v1.0.0` baru dibuat setelah smoke staging selesai (OIDC nyata, SMTP, R2, custom domain, migrasi, cron, backup/rollback, dan monitoring).

### Lokalisasi teks

- Field dokumen memakai fitur `localization` bawaan Payload (`id` default, `en`, `fallback: true`) di `src/payload.config.ts`. Tandai field konten dengan `localized: true` hanya bila isinya memang diterjemahkan.
- Label antarmuka Payload memakai `admin.i18n` dengan `fallbackLanguage: 'id'` dan objek label `{ id, en }` (lihat `src/i18n/adminGroups.ts`).
- Seluruh string UI React, label/opsi Payload, status, empty state, error, email, aria-label, placeholder, dan konfirmasi berada di satu katalog dengan pintu masuk `src/i18n/catalog.ts`. Isinya dipecah per layanan di `src/i18n/catalog/{common,webbuilder,legal,ecommerce,dashboard,email,errors,admin,roles,portal}.ts`; developer cukup mengubah namespace yang relevan, tanpa menyentuh komponen. File `src/i18n/messages/{id,en}.ts` hanya re-export kompatibilitas.
- `translate(locale, key, variables)` mengambil teks dari katalog, mengganti variabel `{nama}`, dan selalu jatuh ke `id` untuk locale yang tidak dikenal. `localizedLabel(key)` menghasilkan `{ id, en }` untuk label Payload. Tiap namespace memakai `defineMessages()` dari `src/i18n/catalog/define.ts` sehingga struktur `en` dipaksa identik dengan `id` oleh TypeScript.
- Dashboard dan portal memakai cookie `oplay-dashboard-locale` (`id`/`en`); resolver server `getServerAppLocale()` memakai cookie bila ada, lalu header `x-locale`. Klien memakai `useAppLocale()`. Cron/email tidak mengunci locale dengan literal `'id'`.
- `tests/int/i18n.int.spec.ts` memastikan kunci `id` dan `en` identik; `tests/int/i18n-hardcoded.int.spec.ts` memastikan semua kunci yang dipanggil tersedia dan teks yang sudah ada di katalog tidak ditulis ulang di source Legal/E-Commerce. Identifier seperti slug, SKU, kode status, nomor perkara, dan ID tenant tidak diterjemahkan.
