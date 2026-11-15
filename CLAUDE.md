# CLAUDE.md — Bloom Builder

Portfolio e-commerce app: customers build flower bouquets in a low-poly 3D scene (pick flowers that fly into the bouquet, pick wrapping paper + ribbon), save up to 5 presets, and pay with Stripe PromptPay (test mode). The shop sells single flowers only — no ready-made products.

**Full spec: `docs/SPEC.md` (Thai). Read the relevant section before starting any task.**

## Stack
- Monorepo: pnpm workspaces + Turborepo
- `apps/web`: Next.js (App Router), TypeScript, Tailwind, next-intl (th/en), TanStack Query, Zustand, react-three-fiber + drei, GSAP
- `apps/api`: NestJS, Mongoose, Passport-JWT, class-validator, @nestjs/schedule, Stripe SDK
- `packages/shared`: shared types, zod schemas, constants, pricing function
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
- API DTOs/types are defined once in `packages/shared` and imported by both apps.
- Soft delete for flowers and customers (`deletedAt` / `isDisabled`).
- Admin routes: `/admin/*` (web) and `/admin/*` (api) guarded by `role === 'admin'`.
- 3D: until real `.glb` models exist, use placeholder primitives colored by `flower.colorHex`. Wrapping paper and ribbon are procedural meshes (color change = material color change).
- Commit messages: Conventional Commits (`feat(api): ...`).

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
