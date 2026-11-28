import React from 'react'

import { translate } from '@/i18n/messages'

import { COMPONENT_REGISTRY_META } from './componentRegistryMeta'
import { CLIENT_COMPONENTS } from './componentRegistryComponents.client'

/* eslint-disable @typescript-eslint/no-explicit-any -- Props blok beragam dan berasal dari editor. */
export type ComponentDefinition = {
  type: string
  category: string
  component: React.ComponentType<any>
  variants: string[]
}

/**
 * Registry klien untuk Live Preview. Tipe dan varian mengikuti metadata yang
 * sama dengan registry server; hanya komponennya yang diganti varian view.
 */
export const COMPONENT_REGISTRY: ComponentDefinition[] = COMPONENT_REGISTRY_META.map((item) => {
  const component = CLIENT_COMPONENTS[item.type]
  if (!component) {
    throw new Error(`Komponen klien untuk blok "${item.type}" belum terdaftar.`)
  }

  return {
    type: item.type,
    category: translate('id', item.category),
    component,
    variants: [...item.variants],
  }
})

export const getComponentRegistryClientMap = () => {
  return COMPONENT_REGISTRY.reduce(
    (acc, item) => {
      acc[item.type] = item.component
      return acc
    },
    {} as { [key: string]: React.ComponentType<any> },
  )
}
