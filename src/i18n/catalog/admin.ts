import { defineMessages } from './define'

export const admin = defineMessages(
  {
    groups: {
      webBuilder: 'Pembangun Web',
      legal: 'Manajemen Hukum',
      ecommerce: 'Katalog E-Commerce',
      shared: 'Data Bersama',
      platform: 'Platform',
    },
    tenantCategories: {
      platform: 'Penyedia SaaS',
      lawFirm: 'Firma hukum',
      legalAid: 'LBH/OBH',
      umkm: 'UMKM',
      companyProfile: 'Perusahaan',
      general: 'Umum',
    },
    services: {
      webBuilder: 'Web Builder',
      legal: 'Legal Management',
      ecommerce: 'E-Commerce Katalog',
    },
    fields: {
      branch: {
        label: 'Cabang',
        description: 'Cabang/subdomain yang memiliki dokumen ini. Kosong = domain utama / seluruh cabang.',
      },
      branchCity: { label: 'Kota' },
      branchSlug: { description: 'Opsional; untuk identifikasi internal.' },
      ssoManaged: {
        label: 'Akun dikelola SSO',
        description: 'Dikelola otomatis oleh alur SSO. Jangan diubah manual.',
      },
      contactLink: { description: 'Tautan ke data kontak klien (untuk pengguna klien).' },
      branchAccess: {
        label: 'Cabang / Subdomain',
        description: 'Wajib tepat satu untuk pengelola cabang. Kosong untuk pengelola utama.',
      },
      legalRole: { label: 'Peran Legal Management' },
      serviceScope: {
        label: 'Cakupan akses layanan',
        description: 'Diberikan pengelola utama = seluruh cabang. Diberikan pengelola cabang = cabang saja.',
        tenant: 'Seluruh cabang ruang kerja',
        branch: 'Cabang tertentu',
      },
      serviceBranch: {
        label: 'Cabang Akses Layanan',
        description: 'Wajib diisi bila cakupan layanan = cabang tertentu.',
      },
      publicationStatus: {
        label: 'Status Publikasi',
        description: 'Pilih draft untuk menyimpan tanpa publikasi.',
      },
      file: {
        label: 'Berkas',
        description: 'Pilih berkas untuk diunggah. Kosongkan bila tidak ingin mengganti berkas.',
      },
      password: {
        label: 'Kata Sandi',
        description: 'Minimal 8 karakter.',
      },
      email: {
        label: 'Surat Elektronik',
        description: 'Alamat surat elektronik akun.',
      },
      amountPaid: {
        description: 'Jumlah pembayaran yang diterima; menentukan saldo.',
      },
      whatsappNumber: {
        description: 'Contoh: 62812xxxxxxx (tanpa +). Dipakai tombol pesan di website.',
      },
      showOnWebsite: {
        description: 'Blok katalog publik hanya menampilkan produk yang ditandai ini.',
      },
    },
    collections: {
      branches: {
        description: 'Cabang/kantor tenant (mis. Kantor Pusat dan cabang wilayah).',
      },
      legalPortalGrants: {
        description:
          'Akses portal sementara per perkara untuk klien tanpa akun platform. Tautan sekali pakai dan dicabut otomatis saat perkara diarsipkan.',
      },
      products: {
        label: 'Produk',
        plural: 'Produk',
        description: 'Katalog produk UMKM (harga, varian, stok, tautan WhatsApp).',
      },
      productCategories: {
        label: 'Kategori Produk',
        plural: 'Kategori Produk',
        description: 'Kategori untuk katalog produk UMKM.',
      },
      catalogInquiries: {
        label: 'Pertanyaan Katalog',
        plural: 'Pertanyaan Katalog',
        description: 'Lead/pertanyaan dari katalog (opsional, sebelum checkout WhatsApp).',
      },
    },
  },
)(
  {
    groups: {
      webBuilder: 'Web Builder',
      legal: 'Legal Management',
      ecommerce: 'E-Commerce Catalog',
      shared: 'Shared Data',
      platform: 'Platform',
    },
    tenantCategories: {
      platform: 'SaaS Provider',
      lawFirm: 'Law firm',
      legalAid: 'Legal Aid (LBH/OBH)',
      umkm: 'UMKM',
      companyProfile: 'Company',
      general: 'General',
    },
    services: {
      webBuilder: 'Web Builder',
      legal: 'Legal Management',
      ecommerce: 'E-Commerce Catalog',
    },
    fields: {
      branch: {
        label: 'Branch',
        description: 'The branch/subdomain that owns this document. Empty = main domain / all branches.',
      },
      branchCity: { label: 'City' },
      branchSlug: { description: 'Optional; for internal identification.' },
      ssoManaged: {
        label: 'SSO-managed account',
        description: 'Managed automatically by the SSO flow. Do not edit manually.',
      },
      contactLink: { description: 'Link to the client contact record (for client users).' },
      branchAccess: {
        label: 'Branch / Subdomain',
        description: 'Exactly one is required for a branch manager. Leave empty for a main manager.',
      },
      legalRole: { label: 'Legal Management Role' },
      serviceScope: {
        label: 'Service access scope',
        description: 'Granted by a main manager = all branches. Granted by a branch manager = that branch only.',
        tenant: 'All workspace branches',
        branch: 'Specific branch',
      },
      serviceBranch: {
        label: 'Service Access Branch',
        description: 'Required when the service scope is a specific branch.',
      },
      publicationStatus: {
        label: 'Publication Status',
        description: 'Choose draft to save without publishing.',
      },
      file: {
        label: 'File',
        description: 'Choose a file to upload. Leave empty to keep the current file.',
      },
      password: {
        label: 'Password',
        description: 'At least 8 characters.',
      },
      email: {
        label: 'Email',
        description: 'Account email address.',
      },
      amountPaid: {
        description: 'Amount received; determines the outstanding balance.',
      },
      whatsappNumber: {
        description: 'Example: 62812xxxxxxx (without +). Used by the website message button.',
      },
      showOnWebsite: {
        description: 'The public catalog block only displays products marked as public.',
      },
    },
    collections: {
      branches: {
        description: 'Tenant branches/offices (for example, the head office and regional branches).',
      },
      legalPortalGrants: {
        description:
          'Temporary per-matter portal access for clients without a platform account. Single-use link and automatically revoked when the matter is archived.',
      },
      products: {
        label: 'Product',
        plural: 'Products',
        description: 'UMKM product catalog with prices, variants, stock, and WhatsApp links.',
      },
      productCategories: {
        label: 'Product Category',
        plural: 'Product Categories',
        description: 'Categories for the UMKM product catalog.',
      },
      catalogInquiries: {
        label: 'Catalog Inquiry',
        plural: 'Catalog Inquiries',
        description: 'Leads/questions from the catalog (optional, before WhatsApp checkout).',
      },
    },
  },
)
