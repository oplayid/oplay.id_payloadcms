import { defineMessages } from './define'

export const portal = defineMessages(
  {
    meta: {
      title: 'Manajemen Perkara',
      description: 'Manajemen perkara {brandName}.',
      portalTitle: 'Portal Klien',
      portalDescription: 'Portal klien {brandName}.',
    },
    layout: {
      clientFallback: 'Klien',
      greeting: 'Portal Klien · Halo, {name}',
      logout: 'Keluar',
      logoutAria: 'Keluar',
      poweredBy: 'Ditenagai oleh {platformName}',
      localeLabel: 'Bahasa portal',
    },
    nav: {
      ariaLabel: 'Navigasi portal',
      summary: 'Ringkasan',
      home: 'Beranda',
    },
    summary: {
      eyebrow: 'Portal klien',
      title: 'Ringkasan Perkara',
      subtitle: 'Pantau progres perkara, jadwal, dan tagihan Anda.',
      freshBadge: 'Data terbaru',
      statsAria: 'Ringkasan angka',
      stats: {
        activeMatters: 'Perkara aktif',
        upcomingDockets: 'Jadwal terdekat',
        totalInvoices: 'Total tagihan',
        unpaid: 'Belum dibayar',
      },
      matters: {
        title: 'Perkara saya',
        description: 'Semua perkara yang masih dapat diakses.',
        empty: 'Belum ada perkara yang dapat diakses.',
      },
      dockets: {
        title: 'Jadwal terdekat',
        description: 'Sidang dan tenggat yang akan datang.',
        empty: 'Tidak ada jadwal terdekat.',
      },
      invoices: {
        title: 'Tagihan',
        description: 'Tagihan yang telah diterbitkan untuk Anda.',
        empty: 'Belum ada tagihan.',
        columns: {
          number: 'Nomor',
          matter: 'Perkara',
          dueDate: 'Jatuh tempo',
          status: 'Status',
          total: 'Total',
          balance: 'Sisa',
        },
      },
    },
    matter: {
      back: 'Kembali ke ringkasan',
      court: {
        title: 'Rincian perkara',
        courtName: 'Pengadilan',
        caseNumber: 'Nomor register',
        stage: 'Tahap saat ini',
      },
      timeline: {
        title: 'Kronologi perkara',
        description: 'Informasi progres yang dibagikan oleh tim hukum.',
        empty: 'Belum ada pembaruan progres yang dapat ditampilkan.',
      },
      dockets: {
        title: 'Jadwal sidang & tenggat',
        empty: 'Belum ada jadwal untuk perkara ini.',
      },
      documents: {
        title: 'Dokumen bersama',
        description: 'Berkas yang dibagikan tim hukum kepada Anda.',
        empty: 'Belum ada dokumen yang dibagikan.',
        fallbackName: 'Dokumen',
        download: 'Unduh',
      },
      invoices: {
        title: 'Tagihan perkara',
        description: 'Tagihan yang sudah diterbitkan (draf tidak ditampilkan).',
        empty: 'Belum ada tagihan untuk perkara ini.',
        dueLine: 'Jatuh tempo {date} · {status}',
        totalLine: 'Total {amount}',
      },
    },
  },
)(
  {
    meta: {
      title: 'Matter Management',
      description: 'Matter management for {brandName}.',
      portalTitle: 'Client Portal',
      portalDescription: 'Client portal for {brandName}.',
    },
    layout: {
      clientFallback: 'Client',
      greeting: 'Client Portal · Hello, {name}',
      logout: 'Sign out',
      logoutAria: 'Sign out',
      poweredBy: 'Powered by {platformName}',
      localeLabel: 'Portal language',
    },
    nav: {
      ariaLabel: 'Portal navigation',
      summary: 'Summary',
      home: 'Home',
    },
    summary: {
      eyebrow: 'Client portal',
      title: 'Matter Summary',
      subtitle: 'Monitor your matter progress, schedule, and invoices.',
      freshBadge: 'Up to date',
      statsAria: 'Summary numbers',
      stats: {
        activeMatters: 'Active matters',
        upcomingDockets: 'Upcoming events',
        totalInvoices: 'Total invoices',
        unpaid: 'Unpaid',
      },
      matters: {
        title: 'My matters',
        description: 'All matters you can still access.',
        empty: 'There are no matters you can access.',
      },
      dockets: {
        title: 'Upcoming events',
        description: 'Upcoming hearings and deadlines.',
        empty: 'There are no upcoming events.',
      },
      invoices: {
        title: 'Invoices',
        description: 'Invoices issued to you.',
        empty: 'There are no invoices yet.',
        columns: {
          number: 'Number',
          matter: 'Matter',
          dueDate: 'Due date',
          status: 'Status',
          total: 'Total',
          balance: 'Balance',
        },
      },
    },
    matter: {
      back: 'Back to summary',
      court: {
        title: 'Matter details',
        courtName: 'Court',
        caseNumber: 'Case number',
        stage: 'Current stage',
      },
      timeline: {
        title: 'Matter timeline',
        description: 'Progress information shared by the legal team.',
        empty: 'There are no progress updates to display.',
      },
      dockets: {
        title: 'Hearings & deadlines',
        empty: 'There are no events for this matter.',
      },
      documents: {
        title: 'Shared documents',
        description: 'Files shared with you by the legal team.',
        empty: 'No documents have been shared.',
        fallbackName: 'Document',
        download: 'Download',
      },
      invoices: {
        title: 'Matter invoices',
        description: 'Issued invoices (drafts are not displayed).',
        empty: 'There are no invoices for this matter.',
        dueLine: 'Due {date} · {status}',
        totalLine: 'Total {amount}',
      },
    },
  },
)
