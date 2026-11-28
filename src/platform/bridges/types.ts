/** DTO publik: sengaja tidak mengekspos dokumen Payload mentah. */
export type PublicCatalogProductDTO = {
  id: string
  name: string
  price: number | null
  discountPrice: number | null
  stockStatus: string
  whatsappNumber: string | null
  images: unknown
}

export type PublicBranchDTO = {
  name: string
  city: string | null
  address: string | null
  phone: string | null
  isMainBranch: boolean
}

export type PublicLegalImpactDTO = {
  matters: number
  dockets: number
  branches: number
}
