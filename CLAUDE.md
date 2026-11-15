# CLAUDE.md — Bloom Builder

Portfolio e-commerce app: customers build flower bouquets in a low-poly 3D scene (pick flowers that fly into the bouquet, pick wrapping paper + ribbon), save up to 5 presets, and pay with Stripe PromptPay (test mode). The shop sells single flowers only — no ready-made products.

**Full spec: `docs/SPEC.md` (Thai). Read the relevant section before starting any task.**

## Stack
- Monorepo: pnpm workspaces + Turborepo
- `apps/web`: Next.js (App Router), TypeScript, Tailwind, next-intl (th/en), TanStack Query, Zustand, react-three-fiber + drei, GSAP
- `apps/api`: NestJS, Mongoose, Passport-JWT, zod validation (no class-validator), @nestjs/swagger (`/docs`, non-production only), argon2, @nestjs/schedule, Stripe SDK
- `packages/shared`: shared types, zod schemas (request/response DTOs), error codes, constants, pricing function, Asia/Bangkok date helpers
- `assets/blender`: .blend sources + export script → `apps/web/public/models/*.glb`

## Commands
```bash
pnpm install
docker compose up -d --wait   # MongoDB replica set rs0 (required for transactions)
pnpm dev                      # web :3000, api :4000
pnpm test                     # all unit tests
pnpm --filter web e2e         # Playwright
pnpm lint && pnpm typecheck
pnpm format                   # prettier (format:check in CI)
stripe listen --forward-to localhost:4000/webhooks/stripe
```

## Non-negotiable rules
1. **Money is integer satang everywhere** (100 THB = 10000). Never use floats for money.
2. **Server is the source of truth for prices.** The web may display a computed price, but `/checkout` always recomputes with `packages/shared` pricing.
3. **Stock is FIFO by lot** (`stockLots`, oldest `receivedAt` first, skip lots expiring before the delivery date). All stock deduction/restoration runs inside a MongoDB transaction with conditional updates (`quantityRemaining: { $gte: n }`). Record `lotAllocations` on the order so stock can be returned to the same lots.
4. Limits come from `packages/shared/src/constants.ts` (`MAX_STEMS_PER_BOUQUET = 6`, `MAX_PRESETS_PER_USER = 5`, `ARRANGEMENT_FEE_SATANG = 10000`), imported from `@bloom-builder/shared`. Never hardcode them.
5. Orders with status `pending_payment` are temporary: hide them from customer history; expire them after `RESERVATION_TTL_MINUTES` and restore stock.
6. Stripe webhooks: verify the signature with the raw body, and make handlers idempotent (store processed event ids).
7. Every user-facing string goes through next-intl (`apps/web/messages/th.json` + `en.json`). API errors return `{ code, message, details? }`; the web translates by `code`.
8. Mobile first: design for a 375px width first, then scale up.
9. Delivery is only to `bangkok` and `pathum_thani`.

## Conventions
- TypeScript strict. No `any` without a comment explaining why.
- API DTOs/types are defined once in `packages/shared` and imported by both apps. In the api, use `@ZodBody(schema)` / `@ZodQuery(schema)` / `@ApiZodResponse(...)` from `apps/api/src/common/zod-openapi.ts` — they validate and document from the same schema. A field-level domain error is a zod custom issue with `params: { code }` (see `addressProvinceInputSchema`); the pipe responds with that code instead of `VALIDATION_ERROR`.
- Auth: `@Auth()` (signed in) / `@Auth('admin')` from `apps/api/src/auth/auth.decorator.ts` on any controller. Access token = `Authorization: Bearer`; refresh token = httpOnly cookie `bb_refresh` (path `/auth`), rotated on every refresh, reuse revokes the session. The strategy re-reads user + session per request, so disable/role change/logout apply immediately.
- Calendar dates (lot `expiresAt`, delivery date) are `YYYY-MM-DD` in Asia/Bangkok; use the helpers in `packages/shared/src/dates.ts`. Sellable stock = `SellableStockService` (`apps/api/src/stock`).
- Seed: `pnpm --filter api seed` (idempotent; needs `SEED_*` vars from `.env.example`).
- Soft delete for flowers and customers (`deletedAt` / `isDisabled`).
- Admin routes: `/admin/*` (web) and `/admin/*` (api) guarded by `role === 'admin'`.
- 3D: until real `.glb` models exist, use placeholder primitives colored by `flower.colorHex`. Wrapping paper and ribbon are procedural meshes (color change = material color change).
- Commit messages: Conventional Commits (`feat(api): ...`).

## Theme
Defined in `apps/web/app/globals.css` (Tailwind v4 `@theme`). **Do not change these values**; use the tokens instead of raw hex or Tailwind palette colours.

| Token | Value | Use |
|---|---|---|
| `primary` | `#586158` | primary actions, headings, brand |
| `secondary` | `#f9f6f0` | secondary surfaces |
| `accent` | `#f3f3f0` | accent surfaces |
| `tertiary` | `#f3f3f0` | tertiary surfaces |
| `neutral` | `#4a4a4a` | body text (default text colour) |
| `base-100` | `#fbf9f8` | base surface |
| `background` | `#fbf9f8` | page background (default) |
| `destructive` | `#8F4748` | errors, delete, sold out |
| `D-background` | `#F4F7F8` | admin/dashboard page background (`/admin/*`) |
| `D-text` | `#475486` | admin/dashboard text (`/admin/*`) |

- Classes: `bg-background text-neutral`, `bg-primary text-secondary`, `text-destructive`, `bg-D-background text-D-text`, opacity modifiers like `text-neutral/70`.
- Fonts (loaded with `next/font/google` in `apps/web/app/fonts.ts`, variables applied on `<html>`):
  - `font-display` = Literata → **Noto Serif Thai** (Thai fallback) → serif — headings
  - `font-body` = Plus Jakarta Sans → **Noto Sans Thai** (Thai fallback) → sans-serif — default for `body` and `font-sans`
- Literata / Plus Jakarta Sans have no Thai glyphs, so the Noto Thai font must stay before the generic family in each stack.

## Design authority
When design guidance conflicts, the order of precedence is:

1. `docs/SPEC.md` and this `CLAUDE.md` (including **Theme** above)
2. `DESIGN.md` (does not exist yet; applies once it is written)
3. The `design-taste-frontend` skill (taste-skill, `.claude/skills/design-taste-frontend/`, project scope, pinned in `skills-lock.json`)

taste-skill is written for marketing websites. Treat it as **taste guidance only** (hierarchy, spacing, copy quality, hover/press feedback, accessibility, 44px tap targets, reduced motion), mainly for the landing page. Specifically:

- **Never change the theme colours or fonts because of the skill.** No dealt palettes or font pairings (`start.mjs deal|css|brand`), no `:root` blocks from the skill, no violet ban applied to product data (a flower's `colorHex`, e.g. lavender, is catalog data, not page design).
- **Thai first:** the skill has no Thai support (its font library has no Thai faces and uses tight negative heading tracking). Keep the Noto Thai fallbacks, do not apply negative letter-spacing to Thai text, and do not apply its English word-count/copy-lint rules to Thai copy. Every string still goes through next-intl.
- **The 3D builder is the product.** The skill classes florists/shops as "place" pages (photo-led, no WebGL, no tabs, no carousels, static WebGL fallback on phones). None of that applies: the builder keeps its WebGL scene on mobile, the bottom-sheet tabs and horizontal card carousel from SPEC §6, and its animations (reduce them under `prefers-reduced-motion`, never replace the scene with a still).
- **App pages are not marketing sections:** builder, checkout, orders, account and `/admin/*` ignore "one section per screen", hero entrance, dealt moments, photo counts and the "never a generic dashboard" rule. Admin uses `D-background` / `D-text` and the dashboard in SPEC §8.
- **Addresses and phones:** the skill's rule 9 (no house number, postcode or real phone format) is for marketing contact blocks only. Address forms, order details, seed data and receipts show full Thai addresses, postcodes and phone numbers.
- **Stack:** never switch Next.js to `output: 'export'`, never copy the skill's kit into `public/assets`, never use its `starter.html` markup, stand-in photo search, or icon download.
- **Do not run the skill's scripts** (`gate.mjs`, `start.mjs`, `consistency.mjs`, `photos.mjs`, `icons.mjs`, `shoot.mjs`, `perf.mjs`, …) and never arm its build (`gate.mjs --start`, `.taste-skill/build.json`). **Gate/checker results do not apply to the builder, checkout or admin pages.** `.taste-skill/` is gitignored.
- **The skill's Stop hook is removed** from our copy of `SKILL.md` (it ran `gate.mjs` on every stop, launching headless Chrome). `npx skills list` therefore reports it as "modified". After `npx skills update`, remove the `hooks:` block again before committing.

## Team boundaries (when running parallel agents)
| Team | May edit |
|---|---|
| api | `apps/api/**` |
| web-shop | `apps/web/app/[locale]/(shop)/**`, `apps/web/components/shop/**` |
| web-3d | `apps/web/components/builder/**`, `apps/web/stores/builder*` |
| web-admin | `apps/web/app/[locale]/admin/**`, `apps/web/components/admin/**` |
| assets | `assets/blender/**`, `apps/web/public/models/**` |

Changes to `packages/shared` must be coordinated through the lead. Only one agent at a time may use the Blender MCP.

## Definition of done
- `pnpm lint && pnpm typecheck && pnpm test` pass
- New strings exist in both `th.json` and `en.json`
- Stock allocation logic changes come with unit tests (multi-lot, expired lot, concurrent last-stem purchase, restore)
