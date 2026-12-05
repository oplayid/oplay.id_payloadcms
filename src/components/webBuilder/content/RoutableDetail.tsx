import type { ComponentType } from 'react'
import type { RoutableContentData } from '@/lib/webbuilder/routableContent'
import ArticleDetail from './ArticleDetail'
import EventDetail from './EventDetail'
import MemberDetail from './MemberDetail'

export type RoutableDetailProps = {
  data: RoutableContentData
}

/**
 * Peta koleksi -> komponen detail.
 *
 * Menambah jenis konten baru cukup: buat renderer-nya, daftarkan di sini, lalu
 * daftarkan koleksinya di `lib/routableCollections` + `payload.config.ts`.
 */
const DETAIL_RENDERERS: Record<string, ComponentType<RoutableDetailProps>> = {
  posts: ArticleDetail,
  members: MemberDetail,
  events: EventDetail,
}

export default function RoutableDetail({ data }: RoutableDetailProps) {
  const Renderer = DETAIL_RENDERERS[data.collection]
  if (!Renderer) return null
  return <Renderer data={data} />
}
