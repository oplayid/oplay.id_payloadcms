import { cleanup, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import { LexicalFieldEditor } from '@/app/(dashboard)/dashboard/components/lexical-field-editor'

const content = JSON.stringify({
  root: {
    type: 'root',
    version: 1,
    children: [
      {
        type: 'paragraph',
        version: 1,
        children: [{ type: 'text', version: 1, text: 'Halo dunia', format: 0 }],
      },
      { type: 'upload', version: 3, relationTo: 'media', value: 'media-1' },
      { type: 'relationship', version: 3, relationTo: 'members', value: 'member-1' },
      { type: 'horizontalrule', version: 1 },
      { type: 'customBlock', version: 1 },
    ],
  },
})

afterEach(cleanup)

describe('LexicalFieldEditor', () => {
  it('renders preserved nodes as placeholders instead of crashing', async () => {
    render(
      createElement(LexicalFieldEditor, {
        value: content,
        onChange: () => undefined,
      }),
    )

    expect(await screen.findByText('Halo dunia')).toBeTruthy()
    expect(await screen.findByText('Gambar tersemat')).toBeTruthy()
    expect(await screen.findByText('Konten terkait')).toBeTruthy()
    expect(await screen.findByText('Format khusus')).toBeTruthy()
  })
})
