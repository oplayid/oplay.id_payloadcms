'use client'

import { Plus, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/Button'
import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import { fieldLabel } from '@/lib/legal/dashboard'

export type AccessSelectOption = { value: string; label: string }
export type TenantAccessFieldOptions = {
  tenants: AccessSelectOption[]
  tenantRoles: Record<string, string[]>
  branchesByTenant: Record<string, AccessSelectOption[]>
  serviceRolesByTenant: Record<string, Record<string, string[]>>
  serviceScopesByTenant: Record<string, string[]>
  moduleLabels: Record<string, string>
}

type Row = Record<string, any>

// Hanya Legal yang punya peran staf tersimpan. Web Builder dan E-Commerce
// wewenangnya turunan dari peran tenant (owner/branch_manager).
const SERVICE_MODULES = ['legal-cases'] as const

const FIELD_BY_MODULE: Record<(typeof SERVICE_MODULES)[number], { role: string; scope: string; branch: string }> = {
  'legal-cases': {
    role: 'legalServiceRole',
    scope: 'legalServiceScope',
    branch: 'legalServiceBranch',
  },
}

function emptyRow(tenantID: string): Row {
  return {
    tenant: tenantID,
    tenantRole: 'member',
    branch: null,
    legalServiceRole: 'none',
    legalServiceScope: 'tenant',
    legalServiceBranch: null,
  }
}

function relationID(value: unknown): string {
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'object') return String((value as { id?: unknown }).id ?? '')
  return String(value)
}

function normalizeRows(value: unknown, options?: TenantAccessFieldOptions): Row[] {
  let parsed = value
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed)
    } catch {
      parsed = []
    }
  }
  if (!Array.isArray(parsed)) return []
  return parsed
    .filter((row) => row && typeof row === 'object')
    .map((row) => {
      const source = row as Row
      const tenantID = relationID(source.tenant)
      const normalized: Row = {
        ...emptyRow(tenantID),
        ...source,
        tenant: tenantID,
        branch: relationID(source.branch) || null,
        legalServiceBranch: relationID(source.legalServiceBranch) || null,
      }
      // Scope yang tidak tersedia untuk actor (misalnya `tenant` bagi manager
      // cabang) harus disimpan sesuai opsi yang benar-benar dipilih form.
      // Jika tidak, select menampilkan `branch` tetapi state tetap `tenant`.
      for (const serviceKey of SERVICE_MODULES) {
        const fields = FIELD_BY_MODULE[serviceKey]
        const scopes = options?.serviceScopesByTenant[tenantID]
        if (scopes?.length && !scopes.includes(String(normalized[fields.scope]))) {
          normalized[fields.scope] = scopes[0]
        }
      }
      return normalized
    })
}

function Select({
  label,
  locale,
  value,
  options,
  onChange,
}: {
  label: string
  locale: ReturnType<typeof useAppLocale>
  value: string
  options: readonly string[]
  onChange: (value: string) => void
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs">
      <span className="font-medium text-muted-foreground">{label}</span>
      <select
        className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {fieldLabel(option, locale) || option}
          </option>
        ))}
      </select>
    </label>
  )
}

function OptionSelect({
  label,
  placeholder,
  value,
  options,
  onChange,
}: {
  label: string
  placeholder: string
  value: string
  options: AccessSelectOption[]
  onChange: (value: string) => void
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs">
      <span className="font-medium text-muted-foreground">{label}</span>
      <select
        className="h-9 w-full rounded-md border border-input bg-white px-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export function TenantAccessEditor({
  value,
  options,
  onChange,
}: {
  value: unknown
  options: TenantAccessFieldOptions
  onChange: (rows: Row[]) => void
}) {
  const locale = useAppLocale()
  const rows = normalizeRows(value, options)

  function update(index: number, patch: Row) {
    onChange(rows.map((row, position) => (position === index ? { ...row, ...patch } : row)))
  }

  function clearServiceFields(row: Row, tenantID = relationID(row.tenant)): Row {
    const next: Row = { ...row }
    for (const serviceKey of SERVICE_MODULES) {
      const fields = FIELD_BY_MODULE[serviceKey]
      next[fields.role] = 'none'
      next[fields.scope] = options.serviceScopesByTenant[tenantID]?.[0] ?? 'tenant'
      next[fields.branch] = null
    }
    return next
  }

  function resetServiceFields(row: Row, tenantID: string): Row {
    return { ...clearServiceFields(row, tenantID), tenant: tenantID, branch: null }
  }

  return (
    <div className="space-y-4 sm:col-span-2">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">
            {translate(locale, 'dashboard.access.membershipsTitle')}
          </p>
          <p className="text-xs text-muted-foreground">
            {translate(locale, 'dashboard.access.hierarchyNote')}
          </p>
        </div>
        <Button
          disabled={options.tenants.length === 0}
          onClick={() => onChange([...rows, emptyRow(options.tenants[0]?.value ?? '')])}
          size="sm"
          type="button"
          variant="outline"
        >
          <Plus aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
          {translate(locale, 'dashboard.access.addMembership')}
        </Button>
      </div>

      {rows.length === 0 && (
        <p className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
          {translate(locale, 'dashboard.access.noMemberships')}
        </p>
      )}

      {rows.map((row, index) => {
        const tenantID = relationID(row.tenant)
        const tenantRoles = options.tenantRoles[tenantID] ?? []
        const tenantRole = tenantRoles.includes(String(row.tenantRole))
          ? String(row.tenantRole)
          : (tenantRoles[0] ?? '')
        const isManagerRow = tenantRole === 'owner' || tenantRole === 'branch_manager'
        const branches = options.branchesByTenant[tenantID] ?? []
        const scopes = options.serviceScopesByTenant[tenantID] ?? []
        const needsRowBranch = tenantRole === 'branch_manager'

        return (
          <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4" key={`${tenantID}-${index}`}>
            <div className="grid gap-3 sm:grid-cols-3">
              <OptionSelect
                label={translate(locale, 'dashboard.access.tenant')}
                placeholder={translate(locale, 'dashboard.access.selectTenant')}
                onChange={(nextTenant) =>
                  onChange(rows.map((current, position) => (position === index ? resetServiceFields(current, nextTenant) : current)))
                }
                options={options.tenants}
                value={tenantID}
              />
              <Select
                label={translate(locale, 'dashboard.access.tenantRole')}
                locale={locale}
                onChange={(nextRole) => {
                  const isManager = nextRole === 'owner' || nextRole === 'branch_manager'
                  const cleared = isManager ? clearServiceFields(row) : row
                  update(index, { ...cleared, tenantRole: nextRole, branch: null })
                }}
                options={tenantRoles}
                value={tenantRole}
              />
              {needsRowBranch ? (
                <OptionSelect
                  label={translate(locale, 'dashboard.access.managedBranches')}
                  placeholder={translate(locale, 'dashboard.access.selectBranch')}
                  onChange={(branch) => update(index, { branch: branch || null })}
                  options={branches}
                  value={relationID(row.branch)}
                />
              ) : (
                <div className="text-xs text-muted-foreground">
                  {translate(
                    locale,
                    isManagerRow ? 'dashboard.access.ownerNote' : 'dashboard.access.managerNote',
                  )}
                </div>
              )}
            </div>

            {!isManagerRow && (
              <div className="grid gap-3 sm:grid-cols-3">
                {SERVICE_MODULES.map((serviceKey) => {
                  const fields = FIELD_BY_MODULE[serviceKey]
                  const role = String(row[fields.role] ?? 'none')
                  const serviceRoles = options.serviceRolesByTenant[tenantID]?.[serviceKey] ?? ['none']
                  const scope = scopes.includes(String(row[fields.scope]))
                    ? String(row[fields.scope])
                    : (scopes[0] ?? 'tenant')
                  const showBranch = role !== 'none' && scope === 'branch'

                  return (
                    <div className="space-y-2 rounded-md border border-border bg-white p-3" key={serviceKey}>
                      <p className="text-xs font-semibold">
                        {options.moduleLabels[serviceKey] ?? serviceKey}
                      </p>
                      <Select
                        label={translate(locale, 'dashboard.access.role')}
                        locale={locale}
                        onChange={(nextRole) =>
                          update(index, {
                            [fields.role]: nextRole,
                            [fields.branch]: nextRole === 'none' ? null : row[fields.branch],
                          })
                        }
                        options={serviceRoles}
                        value={role}
                      />
                      {role !== 'none' && scopes.length > 0 && (
                        <Select
                          label={translate(locale, 'dashboard.access.scope')}
                          locale={locale}
                          onChange={(nextScope) =>
                            update(index, { [fields.scope]: nextScope, [fields.branch]: null })
                          }
                          options={scopes}
                          value={scope}
                        />
                      )}
                      {showBranch && (
                        <OptionSelect
                          label={translate(locale, 'dashboard.access.accessBranch')}
                          placeholder={translate(locale, 'dashboard.access.selectBranch')}
                          onChange={(branch) => update(index, { [fields.branch]: branch || null })}
                          options={branches}
                          value={relationID(row[fields.branch])}
                        />
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            <div className="flex justify-end">
              <Button
                onClick={() => onChange(rows.filter((_, position) => position !== index))}
                size="sm"
                type="button"
                variant="ghost"
              >
                <Trash2 aria-hidden="true" className="mr-1.5 h-3.5 w-3.5" />
                {translate(locale, 'dashboard.access.removeMembership')}
              </Button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
