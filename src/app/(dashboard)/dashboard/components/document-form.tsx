'use client'

import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Copy,
  Loader2,
  Plus,
  Save,
  Trash2,
} from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import { fieldLabel } from '@/lib/legal/dashboard'
import { cn } from '@/lib/legal/utils'

import { DashboardLocaleSwitcher } from './locale-switcher'
import { TenantAccessEditor, type TenantAccessFieldOptions } from './tenant-access-editor'
import { useToast } from './toast'

export type FormFieldView = {
  name: string
  label: string
  type:
    | 'text'
    | 'textMany'
    | 'textarea'
    | 'number'
    | 'date'
    | 'select'
    | 'selectMany'
    | 'checkbox'
    | 'email'
    | 'password'
    | 'relationship'
    | 'json'
    | 'richText'
    | 'upload'
    | 'uploadFile'
    | 'point'
    | 'advanced'
    | 'blocks'
  required: boolean
  readOnly: boolean
  options?: string[]
  relationTo?: string
  hasMany?: boolean
  min?: number
  max?: number
  description?: string
  system: boolean
  blockSchemas?: Array<{
    type: string
    label: string
    fields: FormFieldView[]
  }>
}

export type SaveDocumentAction = (
  slug: string,
  id: string | null,
  values: Record<string, unknown>,
) => Promise<{ ok: true; id?: string; message?: string } | { ok: false; error: string }>

type Option = { value: string; label: string }

function nestedValue(source: unknown, path: string): unknown {
  if (!source || typeof source !== 'object') return undefined
  let current: any = source
  for (const part of path.split('.')) {
    if (current === null || current === undefined) return undefined
    current = current[part]
  }
  return current
}

function relationshipId(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object' && 'id' in value) return String((value as { id: unknown }).id)
  return String(value)
}

function jsonValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

type BlockSchemaView = NonNullable<FormFieldView['blockSchemas']>[number]
type BlockValue = Record<string, any> & { blockType: string }

function setNestedValue<T extends Record<string, any>>(target: T, path: string, value: unknown): T {
  const next = { ...target } as T
  const parts = path.split('.')
  let cursor: Record<string, any> = next
  parts.forEach((part, index) => {
    if (index === parts.length - 1) {
      cursor[part] = value
      return
    }
    cursor[part] = { ...(cursor[part] && typeof cursor[part] === 'object' ? cursor[part] : {}) }
    cursor = cursor[part]
  })
  return next
}

function normalizeBlockValue(value: unknown, locale: string): BlockValue[] {
  let source: unknown = value
  if (typeof source === 'string' && source.trim()) {
    try {
      source = JSON.parse(source)
    } catch {
      source = []
    }
  }
  if (Array.isArray(source)) {
    return source.filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry)) as BlockValue[]
  }
  if (source && typeof source === 'object') {
    const localized = source as Record<string, unknown>
    const selected = localized[locale] ?? localized.id ?? localized.en
    if (Array.isArray(selected)) {
      return selected.filter(
        (entry) => entry && typeof entry === 'object' && !Array.isArray(entry),
      ) as BlockValue[]
    }
  }
  return []
}

function initialBlockValue(schema: BlockSchemaView): BlockValue {
  let block: BlockValue = { blockType: schema.type }
  for (const field of schema.fields) {
    if (field.system || field.readOnly) continue
    let value: unknown = ''
    if (field.type === 'checkbox') value = false
    else if (field.type === 'selectMany' || field.type === 'textMany' || field.type === 'blocks') {
      value = []
    } else if (field.type === 'select') {
      value = field.options?.[0] ?? ''
    }
    block = setNestedValue(block, field.name, value)
  }
  return block
}

function toInputValue(field: FormFieldView, source: Record<string, unknown>): any {
  const value = nestedValue(source, field.name)

  if (field.type === 'uploadFile') return null
  if (field.type === 'checkbox') return Boolean(value)
  if (['json', 'richText', 'point', 'advanced'].includes(field.type)) return jsonValue(value)
  if (field.type === 'textMany') {
    return Array.isArray(value) ? value.map(String).join(', ') : value === null || value === undefined ? '' : String(value)
  }
  if (field.type === 'relationship' || field.type === 'upload') {
    if (field.hasMany) return Array.isArray(value) ? value.map(relationshipId).filter(Boolean) : []
    return relationshipId(value)
  }
  if (field.type === 'date') {
    if (!value) return ''
    const date = new Date(String(value))
    if (Number.isNaN(date.getTime())) return ''
    if (String(field.name).toLowerCase().includes('datetime') || field.name === 'date') {
      const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
      return local.toISOString().slice(0, 16)
    }
    return date.toISOString().slice(0, 10)
  }
  return value === null || value === undefined ? '' : value
}

function displaySystemValue(value: unknown, locale: ReturnType<typeof useAppLocale>): string {
  if (value === null || value === undefined || value === '') return translate(locale, 'common.empty')
  if (typeof value === 'boolean') return translate(locale, value ? 'common.yes' : 'common.no')
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (typeof record.id === 'string') return record.id
    return JSON.stringify(record)
  }
  return String(value)
}

function FieldLabel({ field, htmlFor }: { field: FormFieldView; htmlFor?: string }) {
  return (
    <Label htmlFor={htmlFor}>
      {field.label}
      {field.required && <span className="ml-0.5 text-destructive">*</span>}
    </Label>
  )
}

function BlockFieldEditor({
  field,
  value,
  locale,
  onChange,
  relationOptions,
}: {
  field: FormFieldView
  value: any
  locale: ReturnType<typeof useAppLocale>
  onChange: (value: BlockValue[]) => void
  relationOptions: Record<string, Option[]>
}) {
  const [selectedType, setSelectedType] = useState('')
  const schemas = field.blockSchemas ?? []
  const blocks = normalizeBlockValue(value, locale)

  function updateAt(index: number, next: BlockValue) {
    const copy = [...blocks]
    copy[index] = next
    onChange(copy)
  }

  function move(index: number, delta: number) {
    const target = index + delta
    if (target < 0 || target >= blocks.length) return
    const copy = [...blocks]
    ;[copy[index], copy[target]] = [copy[target], copy[index]]
    onChange(copy)
  }

  function addBlock() {
    const schema = schemas.find((item) => item.type === selectedType)
    if (!schema) return
    onChange([...blocks, initialBlockValue(schema)])
    setSelectedType('')
  }

  return (
    <div className="space-y-3 sm:col-span-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1 space-y-2">
          <FieldLabel field={field} />
          <select
            aria-label={translate(locale, 'dashboard.form.blocks.select')}
            className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
            onChange={(event) => setSelectedType(event.target.value)}
            value={selectedType}
          >
            <option value="">{translate(locale, 'dashboard.form.blocks.select')}</option>
            {schemas.map((schema) => (
              <option key={schema.type} value={schema.type}>
                {schema.label}
              </option>
            ))}
          </select>
        </div>
        <Button disabled={!selectedType} onClick={addBlock} type="button" variant="outline">
          <Plus aria-hidden="true" className="h-4 w-4" />
          {translate(locale, 'dashboard.form.blocks.add')}
        </Button>
      </div>
      {field.description && <p className="text-xs text-muted-foreground">{field.description}</p>}

      {blocks.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
          {translate(locale, 'dashboard.form.blocks.empty')}
        </p>
      ) : (
        blocks.map((block, index) => {
          const schema = schemas.find((item) => item.type === block.blockType)
          const editable = (schema?.fields ?? []).filter((item) => !item.system)

          return (
            <div
              className="space-y-3 rounded-lg border border-border bg-muted/20 p-4"
              key={`${index}-${block.blockType}-${String(block.id ?? '')}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">
                  {schema?.label ?? block.blockType ?? translate(locale, 'dashboard.form.blocks.unnamed')}
                </p>
                <div className="flex items-center gap-1">
                  <Button
                    aria-label={translate(locale, 'dashboard.form.blocks.moveUp')}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                    size="icon"
                    title={translate(locale, 'dashboard.form.blocks.moveUp')}
                    type="button"
                    variant="ghost"
                  >
                    <ChevronUp aria-hidden="true" className="h-4 w-4" />
                  </Button>
                  <Button
                    aria-label={translate(locale, 'dashboard.form.blocks.moveDown')}
                    disabled={index === blocks.length - 1}
                    onClick={() => move(index, 1)}
                    size="icon"
                    title={translate(locale, 'dashboard.form.blocks.moveDown')}
                    type="button"
                    variant="ghost"
                  >
                    <ChevronDown aria-hidden="true" className="h-4 w-4" />
                  </Button>
                  <Button
                    aria-label={translate(locale, 'dashboard.form.blocks.duplicate')}
                    onClick={() => {
                      const duplicate = { ...block }
                      delete duplicate.id
                      onChange([...blocks.slice(0, index + 1), duplicate, ...blocks.slice(index + 1)])
                    }}
                    size="icon"
                    title={translate(locale, 'dashboard.form.blocks.duplicate')}
                    type="button"
                    variant="ghost"
                  >
                    <Copy aria-hidden="true" className="h-4 w-4" />
                  </Button>
                  <Button
                    aria-label={translate(locale, 'dashboard.form.blocks.remove')}
                    onClick={() => onChange(blocks.filter((_, position) => position !== index))}
                    size="icon"
                    title={translate(locale, 'dashboard.form.blocks.remove')}
                    type="button"
                    variant="ghost"
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {editable.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {translate(locale, 'dashboard.form.blocks.noFields')}
                </p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {editable.map((nested) => (
                    <FieldControl
                      field={nested}
                      idPrefix={`block-${index}`}
                      key={nested.name}
                      locale={locale}
                      onChange={(next) => updateAt(index, setNestedValue(block, nested.name, next))}
                      options={relationOptions[nested.relationTo ?? ''] ?? []}
                      relationOptions={relationOptions}
                      value={nestedValue(block, nested.name)}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        })
      )}
    </div>
  )
}

export function DocumentForm({
  fields,
  id,
  initialValues,
  listHref,
  relationOptions,
  singular,
  slug,
  saveAction,
  redirectHref,
  tenantAccessOptions,
}: {
  fields: FormFieldView[]
  id: string | null
  initialValues: Record<string, unknown>
  listHref: string
  relationOptions: Record<string, Option[]>
  singular: string
  slug: string
  saveAction: SaveDocumentAction
  redirectHref?: string
  tenantAccessOptions?: TenantAccessFieldOptions
}) {
  const router = useRouter()
  const locale = useAppLocale()
  const { notify } = useToast()
  const [values, setValues] = useState<Record<string, any>>(() =>
    Object.fromEntries(fields.map((field) => [field.name, toInputValue(field, initialValues)])),
  )
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  const editable = useMemo(() => fields.filter((field) => !field.system), [fields])
  const systemFields = useMemo(() => fields.filter((field) => field.system), [fields])

  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (!dirty) return
      event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function setValue(name: string, value: any) {
    setValues((current) => ({ ...current, [name]: value }))
    setDirty(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    const result = await saveAction(slug, id, values)
    setSaving(false)

    if (!result.ok) {
      notify(result.error, 'error')
      return
    }

    setDirty(false)
    notify(result.message ?? translate(locale, 'common.saved'))
    router.push(redirectHref ?? (result.id ? `${listHref}/${result.id}` : listHref))
    router.refresh()
  }

  return (
    <form className="space-y-6" onSubmit={handleSubmit}>
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" href={listHref}>
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
            {translate(locale, 'dashboard.detail.backToList')}
          </Link>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight">
            {translate(locale, id ? 'dashboard.form.editTitle' : 'dashboard.form.createTitle', {
              name: singular,
            })}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {translate(locale, 'dashboard.form.required')}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <DashboardLocaleSwitcher />
          <Link className={cn('inline-flex h-10 items-center rounded-md border border-input px-4 text-sm font-medium hover:bg-muted')} href={listHref}>
            {translate(locale, 'common.cancel')}
          </Link>
          <Button disabled={saving} type="submit">
            {saving ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Save aria-hidden="true" className="h-4 w-4" />}
            {translate(locale, saving ? 'dashboard.form.saving' : 'common.save')}
          </Button>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader>
            <CardTitle>{translate(locale, 'dashboard.detail.recordInfo')}</CardTitle>
            <CardDescription>{translate(locale, 'dashboard.detail.description')}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            {editable.map((field) => (
              <FieldControl
                field={field}
                key={field.name}
                locale={locale}
                onChange={(value) => setValue(field.name, value)}
                options={relationOptions[field.relationTo ?? ''] ?? []}
                relationOptions={relationOptions}
                tenantAccessOptions={
                  field.name === 'tenants' ? tenantAccessOptions : undefined
                }
                value={values[field.name]}
              />
            ))}
          </CardContent>
        </Card>

        {systemFields.length > 0 && (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{translate(locale, 'dashboard.detail.recordInfo')}</CardTitle>
                <CardDescription>{translate(locale, 'dashboard.detail.description')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {systemFields.map((field) => (
                  <div className="flex items-start justify-between gap-3 border-b border-border pb-2 last:border-0 last:pb-0" key={field.name}>
                    <span className="text-xs text-muted-foreground">{field.label}</span>
                    <span className="max-w-[60%] break-words text-right text-xs font-medium">
                      {displaySystemValue(initialValues[field.name], locale)}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </form>
  )
}

function MultiSelect({
  field,
  options,
  selected,
  locale,
  onChange,
}: {
  field: FormFieldView
  options: Option[]
  selected: string[]
  locale: ReturnType<typeof useAppLocale>
  onChange: (value: string[]) => void
}) {
  const choices = field.options?.length
    ? field.options.map((option) => ({ value: option, label: fieldLabel(option, locale) || option }))
    : options

  return (
    <div className="space-y-2 sm:col-span-2">
      <FieldLabel field={field} />
      <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto rounded-lg border border-input bg-white p-3">
        {choices.length === 0 ? (
          <p className="text-xs text-muted-foreground">{translate(locale, 'dashboard.collection.noItems')}</p>
        ) : (
          choices.map((option) => {
            const active = selected.includes(option.value)
            return (
              <button
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium ring-1 transition-colors',
                  active
                    ? 'bg-primary text-primary-foreground ring-primary'
                    : 'bg-white text-muted-foreground ring-border hover:bg-muted',
                )}
                key={option.value}
                onClick={() =>
                  onChange(
                    active
                      ? selected.filter((entry) => entry !== option.value)
                      : [...selected, option.value],
                  )
                }
                type="button"
              >
                {option.label}
              </button>
            )
          })
        )}
      </div>
      {field.description && <p className="text-xs text-muted-foreground">{field.description}</p>}
    </div>
  )
}

function FieldControl({
  field,
  value,
  locale,
  onChange,
  options,
  idPrefix,
  relationOptions,
  tenantAccessOptions,
}: {
  field: FormFieldView
  value: any
  locale: ReturnType<typeof useAppLocale>
  onChange: (value: any) => void
  options: Option[]
  idPrefix?: string
  relationOptions?: Record<string, Option[]>
  tenantAccessOptions?: TenantAccessFieldOptions
}) {
  const id = `field-${idPrefix ? `${idPrefix}-` : ''}${field.name.replace(/\./g, '-')}`
  const isJson = ['json', 'richText', 'point', 'advanced'].includes(field.type)

  if (field.name === 'tenants' && tenantAccessOptions) {
    return (
      <TenantAccessEditor
        onChange={(rows) => onChange(rows)}
        options={tenantAccessOptions}
        value={value}
      />
    )
  }

  if (field.type === 'uploadFile') {
    return (
      <div className="space-y-2 sm:col-span-2">
        <FieldLabel field={field} htmlFor={id} />
        <input
          accept="*/*"
          className="block w-full rounded-md border border-input bg-white px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
          id={id}
          onChange={(event) => onChange(event.target.files?.[0] ?? null)}
          type="file"
        />
        {field.description && <p className="text-xs text-muted-foreground">{field.description}</p>}
      </div>
    )
  }

  if (field.type === 'checkbox') {
    return (
      <div className="flex items-center gap-2 sm:col-span-2">
        <input
          checked={Boolean(value)}
          className="h-4 w-4 accent-blue-600"
          id={id}
          onChange={(event) => onChange(event.target.checked)}
          type="checkbox"
        />
        <FieldLabel field={field} htmlFor={id} />
      </div>
    )
  }

  if (field.type === 'relationship' || field.type === 'upload' || field.type === 'selectMany') {
    if (field.hasMany || field.type === 'selectMany') {
      return (
        <MultiSelect
          field={field}
          locale={locale}
          onChange={onChange}
          options={options}
          selected={Array.isArray(value) ? value.map(String) : []}
        />
      )
    }
    return (
      <div className="space-y-2">
        <FieldLabel field={field} htmlFor={id} />
        <select
          className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
          id={id}
          onChange={(event) => onChange(event.target.value)}
          value={relationshipId(value)}
        >
          <option value="">{translate(locale, 'dashboard.access.selectPlaceholder')}</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {field.description && <p className="text-xs text-muted-foreground">{field.description}</p>}
      </div>
    )
  }

  if (field.type === 'select') {
    return (
      <div className="space-y-2">
        <FieldLabel field={field} htmlFor={id} />
        <select
          className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
          id={id}
          onChange={(event) => onChange(event.target.value)}
          value={String(value ?? '')}
        >
          {!field.required && <option value="">{translate(locale, 'dashboard.access.selectPlaceholder')}</option>}
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {fieldLabel(option, locale) || option}
            </option>
          ))}
        </select>
        {field.description && <p className="text-xs text-muted-foreground">{field.description}</p>}
      </div>
    )
  }

  if (field.type === 'blocks') {
    return (
      <BlockFieldEditor
        field={field}
        locale={locale}
        onChange={(next) => onChange(next)}
        relationOptions={relationOptions ?? {}}
        value={value}
      />
    )
  }

  if (isJson) {
    return (
      <div className="space-y-2 sm:col-span-2">
        <FieldLabel field={field} htmlFor={id} />
        <textarea
          className="min-h-44 w-full rounded-md border border-input bg-white px-3 py-2 font-mono text-xs leading-relaxed outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
          id={id}
          onChange={(event) => onChange(event.target.value)}
          placeholder={
            field.type === 'json' ? '[]' : field.type === 'point' ? '[105.0, -6.0]' : '{}'
          }
          rows={10}
          spellCheck={false}
          value={String(value ?? '')}
        />
        <p className="text-xs text-muted-foreground">
          {translate(
            locale,
            field.type === 'richText'
              ? 'dashboard.form.descriptionLexical'
              : field.type === 'point'
                ? 'dashboard.form.descriptionPoint'
                : 'dashboard.form.descriptionJson',
          )}
          {field.description ? ` ${field.description}` : ''}
        </p>
      </div>
    )
  }

  if (field.type === 'textarea' || field.type === 'textMany') {
    return (
      <div className="space-y-2 sm:col-span-2">
        <FieldLabel field={field} htmlFor={id} />
        <textarea
          className="min-h-24 w-full rounded-md border border-input bg-white px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
          id={id}
          onChange={(event) => onChange(event.target.value)}
          rows={3}
          value={String(value ?? '')}
        />
        {field.description && <p className="text-xs text-muted-foreground">{field.description}</p>}
        {field.type === 'textMany' && (
          <p className="text-xs text-muted-foreground">
            {translate(locale, 'dashboard.form.textManyHint')}
          </p>
        )}
      </div>
    )
  }

  const inputType =
    field.type === 'number'
      ? 'number'
      : field.type === 'date'
        ? String(field.name).toLowerCase().includes('datetime') || field.name === 'date'
          ? 'datetime-local'
          : 'date'
        : field.type === 'email'
          ? 'email'
          : field.type === 'password'
            ? 'password'
            : 'text'

  return (
    <div className="space-y-2">
      <FieldLabel field={field} htmlFor={id} />
      <Input
        id={id}
        max={field.type === 'number' ? field.max : undefined}
        min={field.type === 'number' ? field.min : undefined}
        onChange={(event) => onChange(event.target.value)}
        placeholder={field.description}
        step={field.type === 'number' ? 'any' : undefined}
        type={inputType}
        value={String(value ?? '')}
      />
      {field.description && <p className="text-xs text-muted-foreground">{field.description}</p>}
    </div>
  )
}
