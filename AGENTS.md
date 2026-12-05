# Agents

Use Payload CMS skill: `.agents/skills/payload/SKILL.md` (details in `.agents/skills/payload/reference/`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Commands (use pnpm)
- Node: see `engines` (`^22.23.4 || >=24.22.1`); CI/Docker use Node 22.23.4. Package manager: pnpm (`packageManager` in package.json).
- Install: `pnpm install`
- Dev: `pnpm dev` (or `pnpm devsafe` to delete `.next` first)
- Lint: `pnpm lint` (ESLint; config in `eslint.config.mjs`)
- Typecheck: `pnpm exec tsc --noEmit` (no `typecheck` script)
- Build: `pnpm build` (Next build; needs env; `output: standalone`). `NEXT_PUBLIC_SERVER_URL` and `R2_PUBLIC_URL` are build-time inlined (CI/Docker build args) and affect URLs/image remote patterns.
- Tests: `pnpm test` = `test:int` then `test:e2e`. `pnpm test:int` = Vitest (`tests/int/**/*.int.spec.ts`, jsdom, setup `vitest.setup.ts`). `pnpm test:e2e` = Playwright (chromium, `tests/e2e/`), starts `pnpm dev` via Playwright `webServer` (reuses existing server if up). CI runs type/import-map diff, lint, tsc, `test:int`, build, and `test:e2e`.
- Payload/codegen: `pnpm generate:types`, `pnpm generate:importmap` (after admin import-map-affecting changes run importmap). Other: `pnpm payload ...`, `pnpm migrate:site`, `pnpm migrate:user-roles`, `pnpm promote:superadmin`, `pnpm fix:tenant-indexes`, `pnpm seed:templates`.

## Architecture (repo-specific)
- Stack: Next.js 16 + Payload 3 (`@payloadcms/next/withPayload`), MongoDB. App Router: `src/app/(frontend)` public, `src/app/(dashboard)` the single unified dashboard, `src/app/(legal)` client portal only, `src/app/(payload)` admin. Config: `src/payload.config.ts` (alias `@payload-config`). TS alias `@/*` -> `./src/*`.
- **`/dashboard` is the only operational dashboard.** It lives in `src/app/(dashboard)/dashboard/` and adapts its navigation and server-side queries to the active tenant's `enabledModules` and the caller's RBAC: platform role (`superadmin|member|client`), per-tenant role (`owner|branch_manager|member` in `users.tenants[].tenantRole`, with `manager` kept as a legacy alias), and per-service grants stored in the same tenant row. `owner` manages the main domain and every branch; `branch_manager` manages exactly one branch/subdomain. Web Builder service role is only `editor`, E-Commerce only `marketing`, and Legal keeps multiple roles selected from the tenant's `legalOrganizationType` (`lawfirm` or `legal-aid`/LBH-OBH; required before Legal main-management roles can be assigned). Lawfirm roles are `managing_partner|senior_associate|associate|paralegal|finance|viewer|internship`; LBH/OBH equivalents are `direktur|pengacara_publik|paralegal|bendahara|viewer|administrasi|internship`. `administrasi` sees all clients/matters but may only assign client/lead lawyer/team; `internship` only reads dockets/court schedules. Every service grant has `*ServiceScope` (`tenant|branch`) and `*ServiceBranch`; owner grants are tenant-wide, branch-manager grants are branch-limited, and multiple grants union without exceeding their boundaries. `superadmin` is root-platform-only, bypasses module/service gates, sees every collection, and is the only role allowed to switch tenant or create/assign `owner`. `unified-collection-meta.ts` is the single source of truth for Web Builder, Legal, and E-Commerce collection metadata. `/workspace`, `/web-dashboard`, and `/catalog-dashboard` are permanent redirects defined in `next.config.ts`; `/admin` remains superadmin-only and internal logins land on `/dashboard` (`client` -> `/portal`).
- **Web Builder** code is grouped: `src/collections/webBuilder/*`, `src/components/webBuilder/*`, `src/lib/webbuilder/*` (page/routing/site/theme/invitations/redirects/guests helpers, `urls.ts`, `contentCache.ts`, etc.). Tenant resolution/URL rules remain in `src/lib/webbuilder/site.ts`, `src/lib/webbuilder/urls.ts` (see README). Catch-all `src/app/(frontend)/[[...segments]]/page.tsx` resolves in order: **Page** (`Pages`) → **Invitation** (`/undangan/...` atau `/undangan/umum/...`) → **Routable content** (`src/lib/webbuilder/routableCollections.ts`) → redirect (termasuk `?to=` legacy) → 404. Pages win on path collisions.
- **Legal (Case Management)**: `src/collections/legal/*` (admin group “Legal Management”), `src/access/legal/*`, `src/hooks/legal/*`, `src/endpoints/legal/*`, `src/lib/legal/*`. Legal operations UI is part of the unified `src/app/(dashboard)/dashboard/*`; only the client portal remains under `src/app/(legal)/portal/*`. Shared UI lives in `src/components/ui/*`. Cron endpoint `src/app/api/cron/docket-reminders/route.ts`. Shared auth/service-role helpers live in `src/access/legal/roles.ts` and `src/lib/legal/*`.
- Multi-tenant plugin covers web builder + legal collections (see `payload.config.ts`). Draft/preview: preview flow uses draft mode + authenticated tenant-member checks in the catch-all; do not expose drafts without access.
- MCP is configured once in `src/plugins/mcp.ts` and mounted in `payload.config.ts`. The `/api/mcp` HTTP endpoint uses Payload API keys (`payload-mcp-api-keys`) owned by internal users; all 28 project collections are registered for find/update, 24 also for create (upload collections `media` and `legal-documents` are find/update only; `audit-logs` and `impersonation-sessions` are find-only; delete is intentionally disabled), auth secrets in `users` responses are redacted, and built-in tools still run with `overrideAccess: false` so Payload access control and tenant scope apply. Optional env: `MCP_DISABLED=true`, `MCP_VERBOSE_LOGS=true`.
- Env gotchas: `SERVER_URL` is runtime root platform origin (must be platform root, not a tenant host) and overrides public URL for server-side canonical/SSO/serverURL behavior. `NEXT_PUBLIC_SERVER_URL` must match in practice and is build-time inlined. `R2_PUBLIC_URL` is build-time for Next image `remotePatterns` (wrong value can break images). See `.env.example`, `.env.coolify.example`, `README.md`.

## Generated / ignore notes
- Do not hand-edit generated: `src/payload-types.ts`, `src/app/(payload)/admin/importMap.js` (also ignored by ESLint). Regenerate via `pnpm generate:types` / `pnpm generate:importmap`.
- After changing admin custom components that affect the import map, run `pnpm generate:importmap`.

## Gotchas worth keeping in mind
- Relationship `filterOptions` can run in contexts where you might expect `overrideAccess` to skip it; when a filter must not block anonymous/public Local API usage, allow when `req.user` is absent (see existing code patterns like those noted around invitations/guests).

## 3-Core Modular Architecture & Zoning Rules

This platform unifies **3 Core Modules** sharing a single MongoDB database, Pocket ID OIDC authentication, and R2/S3 storage:
1. **Core 1 — Visual Web Builder (`src/app/(frontend)`, `src/collections/webBuilder/*`, `src/components/webBuilder/*`):** Public presentation engine rendered via `[[...segments]]/page.tsx` and `CanvasRenderer`.
2. **Core 2 — Legal Case Management (`src/app/(dashboard)/dashboard`, `src/collections/legal/*`):** Operational dashboard inside the unified workspace; client portal stays at `src/app/(legal)/portal/*`.
3. **Core 3 — E-Commerce / Product Catalog (`src/app/(dashboard)/dashboard`, `src/collections/ecommerce/*`):** Lightweight UMKM catalog, categories, and inquiry/WhatsApp checkout inside the same dashboard.

### Shared Layer (`src/collections/shared/*`)
- Acts as the Single Source of Truth across all 3 Cores: `Tenants` (root/company dogfooding tenant + `workspaceCategory` `platform|law-firm|obh-nonprofit|umkm-catalog|company-profile`, virtual `entityGroup`, `enabledModules`, `legalOrganizationType` derived for legal-entity categories, `hasMultipleBranches`), `Branches` (auto-creates default `"Kantor Pusat"` HQ branch on tenant creation), `Users` (Pocket ID OIDC + 2-level RBAC), `Members` (staff/advocate directory synced to public website blocks & legal matter assignments), `Media`, and `Redirects`.

### Two-Zone Boundary & Cross-Core Bridges
- **Strict Zone (`src/components/webBuilder/**`, `src/app/(frontend)/**`):** MUST preserve existing `UniversalPage` resolution order (`Pages` → `Invitation` → `Routable content` → redirect → 404), `CanvasRenderer`, `componentRegistry*.ts`, and theme/font token conventions.
- **Flexible Zone (`src/collections/legal/**`, `src/collections/ecommerce/**`, `src/app/(dashboard)/**`, `src/app/(legal)/portal/**`):** Exempt from `CanvasRenderer` and public theme token rules; follow standard Payload CMS v3 + Tailwind v4 patterns. Dashboard metadata is consolidated in `src/lib/dashboard/*` and exposed through `src/app/(dashboard)/dashboard/unified-collection-meta.ts`.
- **No Cross-Backend Imports:** `collections/legal/` and `collections/ecommerce/` must NEVER import from each other or from `collections/webBuilder/`. Only import from `collections/shared/`, `access/`, `hooks/`, and `lib/`.
- **Real-Time Public Bridge Blocks (`src/components/webBuilder/blocks/`):** Public website sections consuming Legal stats, counseling schedules (`Dockets`), advocate profiles (`Members`), branch networks (`Branches`), or UMKM catalogs (`Products`) must be server-side blocks registered in `componentRegistry.ts`, `componentRegistryClient.ts`, and `componentRegistryMeta.ts`. Always query aggregated counts or explicitly public-flagged records (`isPublic: true` / `showOnWebsite: true`), allow anonymous public Local API reads in `filterOptions` when `req.user` is absent, and invalidate the relevant cache tags with `invalidateContent()` in `afterChange` hooks.
