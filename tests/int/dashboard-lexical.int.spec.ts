import { describe, expect, it } from 'vitest'

import {
  collectPreservedNodeTypes,
  hasUnknownNodeTypes,
  parseLexicalState,
  sanitizeLexicalState,
  type LexicalState,
} from '@/lib/dashboard/lexicalState'

function state(children: Record<string, unknown>[]): LexicalState {
  return { root: { type: 'root', version: 1, children } }
}

function childTypes(value: LexicalState): unknown[] {
  return (value.root.children as Record<string, unknown>[]).map((node) => node.type)
}

describe('dashboard lexical state helpers', () => {
  it('preserves upload, relationship, horizontal rule, and unknown nodes', () => {
    const input = state([
      {
        type: 'paragraph',
        version: 1,
        children: [{ type: 'text', version: 1, text: 'Halo', format: 0 }],
      },
      { type: 'upload', version: 3, relationTo: 'media', value: 'media-1', id: 'upload-1' },
      { type: 'relationship', version: 3, relationTo: 'members', value: 'member-1' },
      { type: 'horizontalrule', version: 1 },
      { type: 'customBlock', version: 1, data: { foo: 'bar' } },
    ])

    const result = sanitizeLexicalState(input)

    expect(childTypes(result)).toEqual([
      'paragraph',
      'upload',
      'relationship',
      'horizontalrule',
      'customBlock',
    ])
    expect((result.root.children as Record<string, unknown>[])[1]).toMatchObject({
      type: 'upload',
      value: 'media-1',
    })
    expect((result.root.children as Record<string, unknown>[])[4]).toMatchObject({
      type: 'customBlock',
      data: { foo: 'bar' },
    })
    expect(collectPreservedNodeTypes(input)).toEqual([
      'upload',
      'relationship',
      'horizontalrule',
      'customBlock',
    ])
    expect(hasUnknownNodeTypes(input)).toBe(true)
  })

  it('does not downgrade h5/h6 headings', () => {
    const result = sanitizeLexicalState(
      state([
        { type: 'heading', version: 1, tag: 'h5', children: [] },
        { type: 'heading', version: 1, tag: 'h6', children: [] },
      ]),
    )

    expect(childTypes(result)).toEqual(['heading', 'heading'])
    expect((result.root.children as Record<string, unknown>[])[0]).toMatchObject({ tag: 'h5' })
  })

  it('normalizes invalid input and empty roots into a paragraph', () => {
    expect(sanitizeLexicalState('').root.children).toHaveLength(1)
    expect(childTypes(sanitizeLexicalState('')).at(0)).toBe('paragraph')

    const brokenJson = sanitizeLexicalState('{"root":')
    expect(childTypes(brokenJson)).toEqual(['paragraph'])

    const emptyRoot = sanitizeLexicalState('{"root":null}')
    expect(emptyRoot.root.type).toBe('root')
    expect(childTypes(emptyRoot)).toEqual(['paragraph'])

    const invalidHeadingTag = sanitizeLexicalState(
      state([
        {
          type: 'heading',
          version: 1,
          tag: 'h9',
          children: [{ type: 'text', version: 1, text: 'Judul', format: 0 }],
        },
      ]),
    )
    expect(childTypes(invalidHeadingTag)).toEqual(['paragraph'])
  })

  it('accepts JSON strings and keeps the root intact', () => {
    const input = state([{ type: 'horizontalrule', version: 1 }])
    const parsed = parseLexicalState(JSON.stringify(input))

    expect(parsed).toEqual(input)
    expect(childTypes(sanitizeLexicalState(JSON.stringify(input)))).toEqual(['horizontalrule'])
  })

  it('flags only truly unknown node types', () => {
    expect(hasUnknownNodeTypes(state([{ type: 'upload', version: 3, value: 'media-1' }]))).toBe(
      false,
    )
    expect(
      hasUnknownNodeTypes(state([{ type: 'paragraph', version: 1, children: [] }])),
    ).toBe(false)
    expect(hasUnknownNodeTypes(state([{ type: 'mystery', version: 1 }]))).toBe(true)
  })
})
