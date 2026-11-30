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
cp apps/api/.env.example apps/api/.env   # set MONGODB_URI to the Atlas dev database
pnpm dev                      # web :3000, api :4000
pnpm dev:lan                  # the same, reachable from a phone on the Wi-Fi (prints the URL)
pnpm preview:lan              # production build of web + api for a phone on the Wi-Fi (real speed)
pnpm test                     # all unit tests (api: in-memory MongoDB, no network)
pnpm --filter web e2e         # Playwright, parallel workers (own api on :4200 + the Atlas test database; see e2e/lanes.ts)
pnpm lint && pnpm typecheck
pnpm format                   # prettier (format:check in CI)
pnpm --filter api restock     # dev/test: seed flowers sellable until today + 7 (--until=, --qty=)
pnpm --filter api seed -- --demo-orders   # test DB: demo customers + 30 days of orders (back office); other DBs need --confirm-dev-database
pnpm --filter api cleanup:demo            # remove demo orders/customers, held stems back to their lots (--dry-run to count)
MONGODB_URI=<prod uri> pnpm --filter api seed:prod -- --confirm-production   # production catalog only (no accounts/orders); refuses unless the DB name ends in -prod
pnpm --filter api db:copy -- --from=<db> --to=<db>   # copy every collection + index into an empty database, then compare counts (never prod)
SCREENS=1 pnpm --filter web e2e screens   # review pack → docs/review/<branch>/screens/ (-g home|presets|checkout|admin); screens-m52|screens-m54|screens-polish for those milestones
SCREENS=1 TAG=before pnpm --filter web e2e screens-m53 --project=desktop   # every page at 375/1440 with recorded api answers; TAG=after replays them, then:
node apps/web/scripts/compare-shots.mjs docs/review/<branch>/m53/before docs/review/<branch>/m53/after   # pixel diff + diff images
pnpm shots -- --m65                       # 3D review pack: every flower kind, mixed, roses, carnation+rose, desktop + 375px → docs/review/<branch>/
pnpm --filter web hero:stills             # redraw public/hero/*.webp after a model or hero bouquet changes (needs pnpm dev)
pnpm --filter web scene:time -- 5         # empty-builder time to first full draw on a phone profile (production build running)
pnpm --filter web check:dev-pages        # production build: /[locale]/dev/sounds answers 404 and is not bundled
stripe listen --forward-to localhost:4000/webhooks/stripe
pnpm --filter api smoke:serverless       # the Vercel function as deployed: nft-traced copy outside the repo, Vercel's ESM→CJS rewrite, Node 22 + --no-experimental-require-module: /health 200 (also in pnpm test)
```

**Phones on `next dev`:** two quick reloads on an iPhone can leave a page un-hydrated (stuck skeleton or a white screen); one more reload clears it. This is the dev server, not the app — production (`pnpm preview:lan`) does not do it. Do not fix it; reproduce on `preview:lan` before treating a phone symptom as a bug.

**Email (M5.2):** Brevo sends every email in development and production; the api refuses to start without `BREVO_API_KEY` and `EMAIL_FROM` (the seed does not need them: it boots only `SeedModule`). Only `NODE_ENV=test` (jest, Playwright) swaps in the in-memory `TestOutbox` and registers `GET /dev/outbox?to=` (Playwright reads links there; api tests use `outbox(ctx)` / `registerUser` in `test/utils/test-app.ts`, which confirms the email). Accounts must confirm their email before signing in. **Owner:** `OWNER_EMAIL` (required outside tests) is always an active, confirmed admin; removing, disabling or inviting it answers `403 OWNER_PROTECTED`. Rate limits live in MongoDB (`RATE_LIMITS` in shared; `RATE_LIMITS=off` only in tests).

**Database:** MongoDB Atlas for dev and production — no Docker. One cluster, one database per environment: `bloom-builder-dev` (`pnpm dev`, seed), `bloom-builder-test` (Playwright), `bloom-builder-prod` (production). Set `MONGODB_URI` in `apps/api/.env`; Atlas is a replica set, so transactions work as-is. Playwright derives the test database from the dev URI (`-dev` → `-test`, see `apps/web/e2e/e2e-env.ts`) and refuses to run on the dev database. Its api seeds and runs `restock` first; a test that buys stems and checks a stock figure owns its seed flower (`e2e/lanes.ts`), never a position in a filtered list. Artifacts (traces) go to `<os tmpdir>/bloom-builder-e2e`, outside the workspace `next dev` watches; do not edit files while the suite runs (each edit rebuilds the dev server under the tests). Jest api tests use `mongodb-memory-server`.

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
10. The shop name customers see is `BRAND_NAME` ("manydokk") from `@bloom-builder/shared`; translation files write `{brand}` (filled once in `apps/web/i18n/request.ts`), emails use the constant. Internal names (`@bloom-builder/*`, databases, `bb_refresh`, `bb_*` keys, `BB-` order numbers) stay.
11. **Never open, print or copy values from `.env*` files** (`.env.example` is fine). To check a secret, grep for its pattern only (e.g. `grep -c '^BREVO_API_KEY=.\+' apps/api/.env`), never output the value.

## Conventions
- TypeScript strict. No `any` without a comment explaining why.
- API DTOs/types are defined once in `packages/shared` and imported by both apps. In the api, use `@ZodBody(schema)` / `@ZodQuery(schema)` / `@ApiZodResponse(...)` from `apps/api/src/common/zod-openapi.ts` — they validate and document from the same schema. A field-level domain error is a zod custom issue with `params: { code }` (see `addressProvinceInputSchema`); the pipe responds with that code instead of `VALIDATION_ERROR`.
- Auth: `@Auth()` (signed in) / `@Auth('admin')` from `apps/api/src/auth/auth.decorator.ts` on any controller. Access token = `Authorization: Bearer`; refresh token = httpOnly cookie `bb_refresh` (path `/auth`), rotated on every refresh, reuse revokes the session (except the token just replaced, once, within `REFRESH_REUSE_GRACE_SECONDS` — a reload can lose the rotation answer). The strategy re-reads user + session per request, so disable/role change/logout apply immediately.
- Calendar dates (lot `expiresAt`, delivery date) are `YYYY-MM-DD` in Asia/Bangkok; use the helpers in `packages/shared/src/dates.ts`. Sellable stock = `SellableStockService` (`apps/api/src/stock`).
- Seed: `pnpm --filter api seed` (idempotent; needs `SEED_*` vars from `.env.example`). After the demo catalog changes, `pnpm --filter api seed -- --reset-catalog` replaces the seed-owned flowers/lots/options (admin-created rows stay). Seed lots are dated from the day it runs; to top up an older dev/test database use `pnpm --filter api restock` (optional `-- --until=YYYY-MM-DD --qty=N`, default today + 7 and 30 stems; refuses production; re-running adds nothing while stock is enough).
- Soft delete for flowers (`deletedAt`). Customers: admins disable (`isDisabled`); only the owner deletes an account for real (`DELETE /admin/customers/:id`, M5.2) — personal data goes in one transaction, orders stay. Code that resolves an order's user must handle a missing one (`DELETED_PERSON` in `apps/api/src/admin/admin-order.mapper.ts`; the web shows "deleted customer").
- Admin routes: `/admin/*` (web) and `/admin/*` (api) guarded by `role === 'admin'`.
- Shared UI lives in `apps/web/components/ui` (Button, Chip, Field/Input, Panel, Modal, ConfirmModal, PageTitle/SectionTitle, ErrorText, SkipLink, Select/Menu…); reuse it instead of repeating class strings. Back office pieces: `components/admin/ui`.
- 3D: every shop flower has a Blender model (M6.5): `flower_<kind>.v<n>.glb`, built by `assets/blender/scripts/build_flower.py` + `flower_<kind>.py`; colour variants share a model (`FLOWER_MODEL_ALIASES`) and only `Petal` is recoloured from `flower.colorHex`. A changed model gets a new version (`build_flower.py` `VERSIONS` = `FLOWER_MODEL_VERSIONS`). Unknown modelKeys and models still loading show one generic stand-in. Wrap and cloud fall back to procedural meshes while loading.

## Workflow
- Start tasks with `/start <brief>` (`.claude/commands/start.md`). Branch per milestone (`feat/<milestone>`), one commit per brief item (Conventional Commits, `Closes #<n>` for a GitHub issue), never merge to `main` until the user says it passed. Push the branch to `origin` after every task and `main` after a merge (never force; the repo is public).
- Report in `docs/reports/<branch>.md` (Thai, gitignored); chat gets only its path. After merging a branch, delete its `docs/reports/<branch>.md` and `docs/review/<branch>/`, and close its issues.
- Open work and known problems are GitHub issues (`gh`, repo `WithawatP/bloom-builder`, labels `milestone` `bug` `tech-debt` `design`), on the project board "manydokk" (https://github.com/users/WithawatP/projects/1: Todo → In Progress → Done on merge, see `/start`).

## Theme
**`DESIGN.md` ("Cloud Cream") is the source of every colour, font, shadow, radius and motion value** — read it before any UI work. Values are not repeated here.

- Implemented in `apps/web/app/globals.css` (Tailwind v4 `@theme static`; Tailwind's default palette and shadows are cleared, so only tokens exist) and mirrored in `packages/shared/src/theme.ts` for the 3D scene and SVG (`themeColors`, `themeShadows`, `sceneColors`, `seedPalette`). `apps/web/app/theme.test.ts` fails if the two drift. To change a value: DESIGN.md first, then both files.
- Use tokens, never raw hex: `bg-background text-ink`, `bg-cloud float-sm`, `text-muted`, `text-danger`, `rounded-card`. Floating surfaces use `float-sm` / `float-md` / `float-lg` (shadow + white top highlight); `cloud-2` trays use `float-tray`.
- Fonts: Lexend (Latin/digits) + Mitr (Thai) via `next/font` in `apps/web/app/fonts.ts`; `font-sans` stack is Lexend → Mitr. Max weight 500 on Thai text, no negative letter-spacing, no uppercase headings.
- 3D components import colours from `@bloom-builder/shared` (`sceneColors`), never typed hex.

## Design authority
When design guidance conflicts, the order of precedence is:

1. `docs/SPEC.md` and this `CLAUDE.md`
2. `DESIGN.md` — **in effect** (Cloud Cream theme, components, layout, motion; Figma file linked in its header)
3. The `design-taste-frontend` skill (taste-skill, `.claude/skills/design-taste-frontend/`, project scope, pinned in `skills-lock.json`)

taste-skill is written for marketing websites. Treat it as **taste guidance only** (hierarchy, spacing, copy quality, hover/press feedback, accessibility, 44px tap targets, reduced motion), mainly for the landing page. Specifically:

- **Never change the theme colours or fonts because of the skill.** No dealt palettes or font pairings (`start.mjs deal|css|brand`), no `:root` blocks from the skill, no violet ban applied to product data (a flower's `colorHex`, e.g. lavender, is catalog data, not page design).
- **Thai first:** the skill has no Thai support (its font library has no Thai faces and uses tight negative heading tracking). Keep Mitr in the font stack, do not apply negative letter-spacing to Thai text, and do not apply its English word-count/copy-lint rules to Thai copy. Every string still goes through next-intl.
- **The 3D builder is the product.** The skill classes florists/shops as "place" pages (photo-led, no WebGL, no tabs, no carousels, static WebGL fallback on phones). None of that applies: the builder keeps its WebGL scene on mobile, the bottom-sheet tabs and horizontal card carousel from SPEC §6, and its animations (reduce them under `prefers-reduced-motion`, never replace the scene with a still).
- **App pages are not marketing sections:** builder, checkout, orders, account and `/admin/*` ignore "one section per screen", hero entrance, dealt moments, photo counts and the "never a generic dashboard" rule. Admin uses the same tokens, flatter (DESIGN.md §9), and the dashboard in SPEC §8.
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
