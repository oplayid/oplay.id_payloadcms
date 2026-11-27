/**
 * Tag cache konten (modul murni, aman diimpor client/server).
 * Setiap perubahan dokumen di Payload memanggil `invalidateContent`
 * dengan tag yang sesuai agar pengunjung langsung melihat versi terbaru.
 */
export const CACHE_TAGS = {
  tenants: 'tenants',
  branches: 'branches',
  pages: 'pages',
  redirects: 'redirects',
  themes: 'themes',
  posts: 'posts',
  members: 'members',
  events: 'events',
  invitations: 'invitations',
  'product-categories': 'product-categories',
  products: 'products',
  'catalog-inquiries': 'catalog-inquiries',
} as const
