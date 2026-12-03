'use client'

import { AutoLinkNode, LinkNode, TOGGLE_LINK_COMMAND } from '@lexical/link'
import {
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  ListItemNode,
  ListNode,
} from '@lexical/list'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin'
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin'
import { ListPlugin } from '@lexical/react/LexicalListPlugin'
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { $setBlocksType } from '@lexical/selection'
import {
  $createHeadingNode,
  $isHeadingNode,
  HeadingNode,
  QuoteNode,
} from '@lexical/rich-text'
import {
  $createParagraphNode,
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  type EditorState,
} from 'lexical'
import { useState } from 'react'

import { Button } from '@/components/ui/Button'
import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'

type LexicalState = { root: Record<string, unknown> }

const SUPPORTED_NODES = new Set([
  'root',
  'paragraph',
  'text',
  'heading',
  'quote',
  'list',
  'listitem',
  'link',
  'autolink',
])

function textNode(text: string): Record<string, unknown> {
  return {
    type: 'text',
    version: 1,
    text,
    format: 0,
    style: '',
    mode: 'normal',
    detail: 0,
  }
}

function paragraphNode(children: Record<string, unknown>[] = []): Record<string, unknown> {
  return {
    type: 'paragraph',
    version: 1,
    children,
    direction: null,
    format: '',
    indent: 0,
    textFormat: 0,
  }
}

function emptyState(): LexicalState {
  return { root: paragraphNode([]) }
}

function parseState(value: unknown): LexicalState {
  let source = value
  if (typeof source === 'string' && source.trim()) {
    try {
      source = JSON.parse(source)
    } catch {
      return emptyState()
    }
  }
  if (source && typeof source === 'object' && 'root' in (source as Record<string, unknown>)) {
    return source as LexicalState
  }
  return emptyState()
}

function collectText(node: unknown): string {
  if (!node || typeof node !== 'object') return ''
  const record = node as Record<string, unknown>
  if (record.type === 'text') return typeof record.text === 'string' ? record.text : ''
  return Array.isArray(record.children) ? record.children.map(collectText).join('') : ''
}

/**
 * Editor dashboard hanya mendaftarkan node dasar. Node kustom (mis. upload atau
 * relationship) tidak boleh membuat form crash; teksnya tetap dipertahankan.
 */
function sanitizeNode(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== 'object') return null
  const record = node as Record<string, unknown>
  const type = typeof record.type === 'string' ? record.type : ''
  const children = Array.isArray(record.children)
    ? record.children.map(sanitizeNode).filter((entry): entry is Record<string, unknown> => Boolean(entry))
    : []

  if (type === 'root') {
    return { ...record, children: children.length > 0 ? children : [paragraphNode([])] }
  }
  if (type === 'text') {
    return { ...record, text: typeof record.text === 'string' ? record.text : '' }
  }
  if (!SUPPORTED_NODES.has(type)) {
    const text = collectText(record)
    return paragraphNode(text ? [textNode(text)] : [])
  }
  if (type === 'heading' && !['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(String(record.tag))) {
    return paragraphNode(children)
  }
  return { ...record, children }
}

function sanitizeState(value: unknown): LexicalState {
  const parsed = parseState(value)
  const root = sanitizeNode(parsed.root)
  return { root: root ?? paragraphNode([]) }
}

function hasUnsupportedNodes(value: unknown): boolean {
  const visit = (node: unknown): boolean => {
    if (!node || typeof node !== 'object') return false
    const record = node as Record<string, unknown>
    if (typeof record.type === 'string' && !SUPPORTED_NODES.has(record.type)) return true
    return Array.isArray(record.children) && record.children.some(visit)
  }
  return visit(parseState(value).root)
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

function EditorToolbar() {
  const [editor] = useLexicalComposerContext()
  const locale = useAppLocale()
  const [linkURL, setLinkURL] = useState('')

  function applyLink() {
    if (!linkURL.trim()) return
    editor.dispatchCommand(TOGGLE_LINK_COMMAND, linkURL.trim())
    setLinkURL('')
  }

  return (
    <div className="space-y-2 border-b border-border pb-2">
      <div className="flex flex-wrap items-center gap-1">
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
          label={translate(locale, 'dashboard.form.lexical.heading')}
          onClick={() =>
            editor.update(() => {
              const selection = $getSelection()
              if (!$isRangeSelection(selection)) return
              $setBlocksType(selection, () => {
                const element = selection.anchor.getNode().getTopLevelElement()
                return $isHeadingNode(element) ? $createParagraphNode() : $createHeadingNode('h2')
              })
            })
          }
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
  const [initialState, setInitialState] = useState(() => sanitizeState(value))
  const [lastEmitted, setLastEmitted] = useState(() => JSON.stringify(sanitizeState(value)))
  const [revision, setRevision] = useState(0)
  const [jsonDraft, setJsonDraft] = useState(() => JSON.stringify(parseState(value), null, 2))
  const [jsonError, setJsonError] = useState('')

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

    setInitialState(parsed as LexicalState)
    setLastEmitted(JSON.stringify(parsed))
    setJsonError('')
    setRevision((current) => current + 1)
    onChange(parsed as LexicalState)
  }

  return (
    <div className="space-y-2">
      <LexicalComposer
        key={revision}
        initialConfig={{
          namespace: 'dashboard-rich-text',
          nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode, AutoLinkNode],
          onError: (error) => console.error('[dashboard] editor rich text:', error),
          editorState: JSON.stringify(initialState),
          theme: {
            paragraph: 'mb-2',
            text: {
              bold: 'font-bold',
              italic: 'italic',
              underline: 'underline',
              code: 'rounded bg-muted px-1 font-mono text-xs',
            },
            heading: {
              h1: 'mb-2 text-2xl font-bold',
              h2: 'mb-2 text-xl font-semibold',
              h3: 'mb-2 text-lg font-semibold',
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

      {hasUnsupportedNodes(value) && (
        <p className="text-xs text-amber-700">
          {translate(locale, 'dashboard.form.lexical.unsupported')}
        </p>
      )}

      <details
        className="rounded-md border border-border bg-muted/20 p-3 text-xs"
        onToggle={(event) => {
          if (event.currentTarget.open) {
            setJsonDraft(JSON.stringify(parseState(value), null, 2))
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
