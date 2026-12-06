'use client'

import { AutoLinkNode, LinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link'
import {
  INSERT_CHECK_LIST_COMMAND,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  ListItemNode,
  ListNode,
} from '@lexical/list'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import {
  DecoratorBlockNode,
  type SerializedDecoratorBlockNode,
} from '@lexical/react/LexicalDecoratorBlockNode'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin'
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin'
import { ListPlugin } from '@lexical/react/LexicalListPlugin'
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { $setBlocksType } from '@lexical/selection'
import {
  $createHeadingNode,
  $createQuoteNode,
  $isHeadingNode,
  $isQuoteNode,
  HeadingNode,
  QuoteNode,
  type HeadingTagType,
} from '@lexical/rich-text'
import {
  $createParagraphNode,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  INDENT_CONTENT_COMMAND,
  OUTDENT_CONTENT_COMMAND,
  type EditorState,
  type ElementFormatType,
  type NodeKey,
  type SerializedLexicalNode,
} from 'lexical'
import { useEffect, useMemo, useState } from 'react'

import { Button } from '@/components/ui/Button'
import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import {
  HEADING_TAGS,
  PRESERVED_NODE_TYPES,
  collectPreservedNodeTypes,
  hasUnknownNodeTypes,
  parseLexicalState,
  sanitizeLexicalState,
  type LexicalState,
} from '@/lib/dashboard/lexicalState'

type PassthroughJson = Record<string, unknown> & { type: string }

function passthroughDetail(type: string, json: Record<string, unknown>): string {
  const rawValue = json.value
  const id =
    rawValue && typeof rawValue === 'object'
      ? (rawValue as { id?: unknown }).id
      : rawValue

  if (type === 'upload') return typeof id === 'string' ? id : ''
  if (type === 'relationship') {
    const relationTo = typeof json.relationTo === 'string' ? json.relationTo : ''
    return [relationTo, typeof id === 'string' ? id : ''].filter(Boolean).join(' · ')
  }
  return ''
}

/**
 * Placeholder untuk node yang tidak dirender native oleh editor dashboard.
 * Data aslinya disimpan apa adanya pada node passthrough.
 */
function PassthroughBlock({ type, json }: { type: string; json: Record<string, unknown> }) {
  const locale = useAppLocale()

  if (type === 'horizontalrule') {
    return <hr className="my-4 border-t border-border" />
  }

  const label =
    type === 'upload'
      ? translate(locale, 'dashboard.form.lexical.embeddedImage')
      : type === 'relationship'
        ? translate(locale, 'dashboard.form.lexical.embeddedRelationship')
        : translate(locale, 'dashboard.form.lexical.unknownBlock')
  const detail = passthroughDetail(type, json)

  return (
    <div
      className="my-2 select-none rounded-md border border-dashed border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground"
      contentEditable={false}
    >
      <span className="font-medium text-foreground">{label}</span>
      {detail ? <span className="ml-2 font-mono">{detail}</span> : null}
      <span className="ml-2">· {translate(locale, 'dashboard.form.lexical.preserved')}</span>
    </div>
  )
}

/**
 * Node passthrough menyimpan seluruh JSON asli sehingga export ulang tidak
 * menghilangkan data. Tipe dibuat dinamis agar node masa depan tetap aman.
 */
function createPassthroughNodeClass(nodeType: string) {
  class DashboardPassthroughNode extends DecoratorBlockNode {
    __json: PassthroughJson

    constructor(json: PassthroughJson, format: ElementFormatType = '', key?: NodeKey) {
      super(format, key)
      this.__json = json
    }

    static getType(): string {
      return nodeType
    }

    static clone(node: DashboardPassthroughNode): DashboardPassthroughNode {
      return new DashboardPassthroughNode(node.__json, node.__format, node.__key)
    }

    static importJSON(
      serialized: SerializedLexicalNode & Record<string, unknown>,
    ): DashboardPassthroughNode {
      const format = (serialized.format ?? '') as ElementFormatType
      return new DashboardPassthroughNode({ ...serialized, type: nodeType }, format)
    }

    exportJSON(): SerializedDecoratorBlockNode {
      return {
        version: 1,
        ...this.__json,
        type: nodeType,
      } as SerializedDecoratorBlockNode
    }

    decorate() {
      return <PassthroughBlock json={this.__json} type={nodeType} />
    }
  }

  return DashboardPassthroughNode
}

type PassthroughNodeClass = ReturnType<typeof createPassthroughNodeClass>

const passthroughNodeCache = new Map<string, PassthroughNodeClass>()

function getPassthroughNodeClass(type: string): PassthroughNodeClass {
  const cached = passthroughNodeCache.get(type)
  if (cached) return cached
  const created = createPassthroughNodeClass(type)
  passthroughNodeCache.set(type, created)
  return created
}

function $createPreservedNode(type: string, json: Record<string, unknown> = {}) {
  const NodeClass = getPassthroughNodeClass(type)
  return new NodeClass({ ...json, type })
}

const NATIVE_NODES = [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode, AutoLinkNode]

function buildNodeClasses(state: LexicalState) {
  const passthroughTypes = new Set<string>([
    ...PRESERVED_NODE_TYPES,
    ...collectPreservedNodeTypes(state),
  ])
  return [
    ...NATIVE_NODES,
    ...[...passthroughTypes].map((type) => getPassthroughNodeClass(type)),
  ]
}

function ToolbarButton({
  label,
  onClick,
}: {
  label: string
  onClick: () => void
}) {
  return (
    <button
      aria-label={label}
      className="h-8 rounded-md border border-input bg-white px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      title={label}
      type="button"
    >
      {label}
    </button>
  )
}

function BlockTypeSelect() {
  const [editor] = useLexicalComposerContext()
  const locale = useAppLocale()
  const [blockType, setBlockType] = useState('paragraph')

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection()
        if (!$isRangeSelection(selection)) return
        const topLevel = selection.anchor.getNode().getTopLevelElement()
        const next = $isHeadingNode(topLevel) ? topLevel.getTag() : 'paragraph'
        setBlockType((current) => (current === next ? current : next))
      })
    })
  }, [editor])

  function applyBlockType(next: string) {
    editor.update(() => {
      const selection = $getSelection()
      if (!$isRangeSelection(selection)) return
      $setBlocksType(selection, () =>
        next === 'paragraph'
          ? $createParagraphNode()
          : $createHeadingNode(next as HeadingTagType),
      )
    })
  }

  return (
    <select
      aria-label={translate(locale, 'dashboard.form.lexical.blockStyle')}
      className="h-8 rounded-md border border-input bg-white px-2 text-xs font-medium text-muted-foreground outline-none focus:border-ring"
      onChange={(event) => applyBlockType(event.target.value)}
      value={blockType}
    >
      <option value="paragraph">{translate(locale, 'dashboard.form.lexical.paragraph')}</option>
      {HEADING_TAGS.map((tag) => (
        <option key={tag} value={tag}>
          {tag.toUpperCase()}
        </option>
      ))}
    </select>
  )
}

function EditorToolbar() {
  const [editor] = useLexicalComposerContext()
  const locale = useAppLocale()
  const [linkURL, setLinkURL] = useState('')

  function applyLink() {
    if (!linkURL.trim()) return
    editor.dispatchCommand(TOGGLE_LINK_COMMAND, linkURL.trim())
    setLinkURL('')
  }

  function toggleQuote() {
    editor.update(() => {
      const selection = $getSelection()
      if (!$isRangeSelection(selection)) return
      const isQuote = $isQuoteNode(selection.anchor.getNode().getTopLevelElement())
      $setBlocksType(selection, () => (isQuote ? $createParagraphNode() : $createQuoteNode()))
    })
  }

  function insertHorizontalRule() {
    editor.update(() => {
      const selection = $getSelection()
      if (!$isRangeSelection(selection)) return
      const topLevel = selection.anchor.getNode().getTopLevelElement()
      if (!$isElementNode(topLevel)) return

      const rule = $createPreservedNode('horizontalrule', { version: 1 })
      topLevel.insertAfter(rule)
      const paragraph = $createParagraphNode()
      rule.insertAfter(paragraph)
      paragraph.selectStart()
    })
  }

  return (
    <div className="space-y-2 border-b border-border pb-2">
      <div className="flex flex-wrap items-center gap-1">
        <BlockTypeSelect />
        <ToolbarButton
          label={translate(locale, 'dashboard.form.lexical.bold')}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'bold')}
        />
        <ToolbarButton
          label={translate(locale, 'dashboard.form.lexical.italic')}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'italic')}
        />
        <ToolbarButton
          label={translate(locale, 'dashboard.form.lexical.underline')}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'underline')}
        />
        <ToolbarButton
          label={translate(locale, 'dashboard.form.lexical.strikethrough')}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'strikethrough')}
        />
        <ToolbarButton
          label={translate(locale, 'dashboard.form.lexical.inlineCode')}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, 'code')}
        />
        <ToolbarButton
          label={translate(locale, 'dashboard.form.lexical.quote')}
          onClick={toggleQuote}
        />
        <ToolbarButton
          label={translate(locale, 'dashboard.form.lexical.bulletList')}
          onClick={() => editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined)}
        />
        <ToolbarButton
          label={translate(locale, 'dashboard.form.lexical.numberedList')}
          onClick={() => editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined)}
        />
        <ToolbarButton
          label={translate(locale, 'dashboard.form.lexical.checklist')}
          onClick={() => editor.dispatchCommand(INSERT_CHECK_LIST_COMMAND, undefined)}
        />
        <ToolbarButton
          label={translate(locale, 'dashboard.form.lexical.horizontalRule')}
          onClick={insertHorizontalRule}
        />
        <ToolbarButton
          label={translate(locale, 'dashboard.form.lexical.indent')}
          onClick={() => editor.dispatchCommand(INDENT_CONTENT_COMMAND, undefined)}
        />
        <ToolbarButton
          label={translate(locale, 'dashboard.form.lexical.outdent')}
          onClick={() => editor.dispatchCommand(OUTDENT_CONTENT_COMMAND, undefined)}
        />
        <ToolbarButton
          label={translate(locale, 'dashboard.form.lexical.link')}
          onClick={() => setLinkURL('https://')}
        />
      </div>
      {linkURL && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label={translate(locale, 'dashboard.form.lexical.linkPlaceholder')}
            className="h-8 min-w-48 flex-1 rounded-md border border-input bg-white px-2 text-xs outline-none focus:border-ring"
            onChange={(event) => setLinkURL(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                applyLink()
              }
            }}
            value={linkURL}
          />
          <Button onClick={applyLink} size="sm" type="button" variant="outline">
            {translate(locale, 'dashboard.form.lexical.applyLink')}
          </Button>
        </div>
      )}
    </div>
  )
}

export function LexicalFieldEditor({
  id,
  value,
  onChange,
}: {
  id?: string
  value: unknown
  onChange: (value: LexicalState) => void
}) {
  const locale = useAppLocale()
  const [initialState, setInitialState] = useState(() => sanitizeLexicalState(value))
  const [lastEmitted, setLastEmitted] = useState(() => JSON.stringify(sanitizeLexicalState(value)))
  const [revision, setRevision] = useState(0)
  const [jsonDraft, setJsonDraft] = useState(() => JSON.stringify(parseLexicalState(value), null, 2))
  const [jsonError, setJsonError] = useState('')

  const nodeClasses = useMemo(() => buildNodeClasses(initialState), [initialState])

  function applyJSON() {
    let parsed: unknown
    try {
      parsed = JSON.parse(jsonDraft)
    } catch {
      setJsonError(translate(locale, 'dashboard.form.lexical.jsonInvalid'))
      return
    }
    if (!parsed || typeof parsed !== 'object' || !('root' in parsed)) {
      setJsonError(translate(locale, 'dashboard.form.lexical.jsonInvalid'))
      return
    }

    const next = sanitizeLexicalState(parsed)
    setInitialState(next)
    setLastEmitted(JSON.stringify(next))
    setJsonError('')
    setRevision((current) => current + 1)
    onChange(next)
  }

  return (
    <div className="space-y-2">
      <LexicalComposer
        key={revision}
        initialConfig={{
          namespace: 'dashboard-rich-text',
          nodes: nodeClasses,
          onError: (error) => console.error('[dashboard] editor rich text:', error),
          editorState: JSON.stringify(initialState),
          theme: {
            paragraph: 'mb-2',
            text: {
              bold: 'font-bold',
              italic: 'italic',
              underline: 'underline',
              strikethrough: 'line-through',
              code: 'rounded bg-muted px-1 font-mono text-xs',
            },
            heading: {
              h1: 'mb-2 text-2xl font-bold',
              h2: 'mb-2 text-xl font-semibold',
              h3: 'mb-2 text-lg font-semibold',
              h4: 'mb-2 text-base font-semibold',
              h5: 'mb-2 text-sm font-semibold',
              h6: 'mb-2 text-sm font-medium',
            },
            list: {
              ul: 'mb-2 list-disc pl-6',
              ol: 'mb-2 list-decimal pl-6',
              listitem: 'mb-1',
            },
            quote: 'mb-2 border-l-4 border-border pl-3 italic text-muted-foreground',
          },
        }}
      >
        <div className="rounded-md border border-input bg-white">
          <div className="p-2">
            <EditorToolbar />
          </div>
          <RichTextPlugin
            contentEditable={
              <ContentEditable
                aria-label={translate(locale, 'dashboard.form.lexical.contentLabel')}
                className="min-h-32 px-3 pb-3 text-sm outline-none"
                id={id}
              />
            }
            ErrorBoundary={LexicalErrorBoundary}
            placeholder={
              <div className="px-3 pb-3 text-sm text-muted-foreground">
                {translate(locale, 'dashboard.form.lexical.placeholder')}
              </div>
            }
          />
          <HistoryPlugin />
          <LinkPlugin />
          <ListPlugin />
          <OnChangePlugin
            onChange={(editorState: EditorState) => {
              const serialized = JSON.stringify(editorState.toJSON())
              if (serialized === lastEmitted) return
              setLastEmitted(serialized)
              onChange(editorState.toJSON() as LexicalState)
            }}
          />
        </div>
      </LexicalComposer>

      {hasUnknownNodeTypes(value) && (
        <p className="text-xs text-amber-700">
          {translate(locale, 'dashboard.form.lexical.unsupported')}
        </p>
      )}

      <details
        className="rounded-md border border-border bg-muted/20 p-3 text-xs"
        onToggle={(event) => {
          if (event.currentTarget.open) {
            setJsonDraft(JSON.stringify(parseLexicalState(value), null, 2))
            setJsonError('')
          }
        }}
      >
        <summary className="cursor-pointer font-medium">
          {translate(locale, 'dashboard.form.lexical.jsonToggle')}
        </summary>
        <div className="mt-3 space-y-2">
          <textarea
            aria-label={translate(locale, 'dashboard.form.lexical.jsonLabel')}
            className="min-h-32 w-full rounded-md border border-input bg-white p-2 font-mono text-xs outline-none focus:border-ring"
            onChange={(event) => setJsonDraft(event.target.value)}
            rows={8}
            spellCheck={false}
            value={jsonDraft}
          />
          <Button onClick={applyJSON} size="sm" type="button" variant="outline">
            {translate(locale, 'dashboard.form.lexical.jsonApply')}
          </Button>
          {jsonError && <p className="text-destructive">{jsonError}</p>}
        </div>
      </details>
    </div>
  )
}
