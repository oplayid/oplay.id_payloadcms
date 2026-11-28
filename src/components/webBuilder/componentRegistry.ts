import React from 'react'

import { translate } from '@/i18n/messages'

import { COMPONENT_REGISTRY_META } from './componentRegistryMeta'
import { SERVER_COMPONENTS } from './componentRegistryComponents.server'

/* eslint-disable @typescript-eslint/no-explicit-any -- Props blok beragam dan berasal dari editor. */
export type ComponentDefinition = {
  type: string
  category: string
  component: React.ComponentType<any>
  variants: string[]
}

/**
 * Registry server dibangun dari metadata. Menambah blok cukup mendaftarkan
 * komponen di peta komponen + metadata; array tidak duplikat lagi.
 */
export const COMPONENT_REGISTRY: ComponentDefinition[] = COMPONENT_REGISTRY_META.map((item) => {
  const component = SERVER_COMPONENTS[item.type]
  if (!component) {
    throw new Error(`Komponen server untuk blok "${item.type}" belum terdaftar.`)
  }

  return {
    type: item.type,
    category: translate('id', item.category),
    component,
    variants: [...item.variants],
  }
})

export const getComponentRegistryMap = () => {
  return COMPONENT_REGISTRY.reduce(
    (acc, item) => {
      acc[item.type] = item.component
      return acc
    },
    {} as { [key: string]: React.ComponentType<any> },
  )
}
