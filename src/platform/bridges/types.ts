/** DTO publik: sengaja tidak mengekspos dokumen Payload mentah. */
export type PublicCatalogVariantDTO = {
  name: string
  value: string | null
  priceDelta: number
}

export type PublicCatalogProductDTO = {
  id: string
  slug: string
  name: string
  description: string | null
  categoryID: string | null
  categoryName: string | null
  price: number | null
  discountPrice: number | null
  stockStatus: string
  whatsappNumber: string | null
  images: unknown
  variants: PublicCatalogVariantDTO[]
}

export type PublicCatalogCategoryDTO = {
  id: string
  slug: string
  name: string
}

export type PublicCatalogPageDTO = {
  docs: PublicCatalogProductDTO[]
  totalDocs: number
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
