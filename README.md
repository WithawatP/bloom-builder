# manydokk

**Arrange a low-poly 3D bouquet — pick the flowers, the wrapping paper and the ribbon — then pay
with PromptPay.**

### [▶ Live demo: manydokk.vercel.app](https://manydokk.vercel.app)

Stripe **test mode**: no real money moves. A portfolio e-commerce app for a small Bangkok flower
shop that sells single stems only, so every bouquet is one the customer arranged.

![The home page on a laptop: the 3D bouquet on its cloud next to the title and the two buttons](docs/readme/home.png)

| The builder on a laptop                                                                                                           | The builder on a phone                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| ![The builder on a laptop: categories, the bouquet on its cloud, the flower cards and the total](docs/readme/builder-desktop.png) | ![The builder on a phone: the bouquet above a bottom sheet of flower cards](docs/readme/builder-mobile.png) |

## Try it

1. **Sign up** at [manydokk.vercel.app](https://manydokk.vercel.app) with an email address you can
   open: the account must be confirmed through a link sent by email before you can sign in.
2. **Arrange a bouquet** in the builder: up to six flowers, a wrapping paper and a ribbon.
3. **Check out**: add a delivery address (Bangkok or Pathum Thani) and pick a delivery date.
4. **Pay**: the order page shows a QR code. Scan it with your phone camera and tap
   **Simulate scan** on the Stripe page that opens, or press **Simulate the scan** under the QR.
5. The order page switches to **paid** by itself, a few seconds later.

> This is Stripe test mode: nothing is charged. Do not enter real card details, and use a made-up
> address and phone number.

## Technical highlights

- **Money is integer satang, priced by the server.** The pricing function in `packages/shared`
  rejects anything that is not a non-negative safe integer; the web uses it for display, and
  `POST /checkout` recomputes the total from the catalogue and charges that amount
  (`apps/api/src/orders/checkout.service.ts`).
- **FIFO stock by lot, inside MongoDB transactions.** Stems are taken from the oldest lot first,
  skipping lots that expire before the delivery date, with conditional updates
  (`quantityRemaining: { $gte: n }`); the allocations are stored on the order so the stems go back
  to the same lots (`apps/api/src/stock/stock-allocator.ts`). Unpaid orders hold their stems for
  15 minutes, then expire and give them back: a scheduled job in a long-running api, and on Vercel
  an external cron plus a release before every stock read and inside the checkout transaction.
- **Stripe webhooks are verified and idempotent.** The signature is checked against the raw request
  body, and each event id is stored in `processedEvents` in the same transaction as the order
  change, so a redelivered event changes nothing.
- **First-party auth cookie.** The web forwards `/api/*` to the api (`apps/web/proxy.ts`), so the
  httpOnly refresh cookie belongs to the web's own origin. Refresh tokens rotate on every use, and
  reusing an old one revokes the session.
- **One set of zod schemas for both apps.** Request and response schemas live in
  `packages/shared`; the api validates and documents its endpoints (Swagger) from them, and the web
  reuses them in its forms. API errors are `{ code, message }` and the web translates by `code`.
- **Thai and English** throughout (next-intl, `apps/web/messages/th.json` and `en.json`), designed
  for a 375px phone first.
- **3D scene in react-three-fiber + drei.** Every flower is a Blender model built from a Python
  script (`assets/blender/scripts`); colour variants share one model and only the petals are
  recoloured.

## Tech stack

|         |                                                                                                             |
| ------- | ----------------------------------------------------------------------------------------------------------- |
| Web     | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, next-intl, TanStack Query, Zustand, GSAP    |
| 3D      | three.js, react-three-fiber, drei; models made in Blender from Python scripts, exported as glTF             |
| API     | NestJS, Mongoose on MongoDB Atlas, Passport JWT, zod, Swagger, argon2, Stripe (PromptPay), Brevo email      |
| Shared  | `packages/shared`: zod schemas, types, error codes, limits, the pricing function, Asia/Bangkok date helpers |
| Tests   | Vitest + Testing Library (web), Jest with an in-memory MongoDB (api), Playwright end to end                 |
| Hosting | Vercel (web, and the api as a Vercel Function), MongoDB Atlas, Vercel Blob                                  |
| Tooling | pnpm workspaces, Turborepo, ESLint, Prettier                                                                |

```
apps/
  web/              Next.js storefront, 3D builder and back office (/admin)
  api/              NestJS api: auth, catalog, orders, payments, stock, admin, …
packages/
  shared/           schemas, types, constants and pricing used by web and api
assets/blender/     .blend sources and the scripts that build and export the models
docs/               SPEC.md (full specification, Thai), DEPLOY.md (deployment checklist, Thai)
DESIGN.md           design system: colours, type, depth, motion, layout
```

## Run locally

Needs Node.js 22+, pnpm and a MongoDB database that is a replica set (a free MongoDB Atlas cluster
works), because stock changes use transactions.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

Fill in `apps/api/.env`; every variable is explained in
[`apps/api/.env.example`](apps/api/.env.example). The api needs a database URI ending in
`/bloom-builder-dev`, a Brevo API key and sender address (it sends the confirmation emails), the
shop owner's email, and the demo accounts the seed creates. Payments default to the mock provider,
so no Stripe account is needed.

```bash
pnpm --filter api seed     # demo flowers, stock, wrapping options and accounts
pnpm dev                   # web http://localhost:3000, api http://localhost:4000 (docs at /docs)

pnpm test                  # unit tests (api on an in-memory MongoDB)
pnpm lint && pnpm typecheck
```

Deploying (two Vercel projects, Atlas, Blob, Brevo, Stripe, an external cron) is a step-by-step
checklist in [docs/DEPLOY.md](docs/DEPLOY.md) (Thai).

## How it was built

Built with [Claude Code](https://claude.com/claude-code) as the coding assistant. The project owner
wrote the specification and the design and reviewed every round of work before it was merged; the
rules it follows are in [CLAUDE.md](CLAUDE.md) and [docs/SPEC.md](docs/SPEC.md).
