# manydokk

**Build a bouquet in 3D, then order it.** manydokk is a portfolio e-commerce app for a small
Bangkok flower shop. Customers pick single flowers that fly into a low-poly bouquet on a cloud,
choose the wrapping paper and the ribbon, save up to five favourites, and pay with PromptPay
(Stripe, test mode). The shop sells single stems only: every bouquet is one the customer arranged.

![The home page on a laptop: the 3D bouquet on its cloud next to the title and the two buttons](docs/readme/home.png)

| The builder on a laptop                                                                                                           | The builder on a phone                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| ![The builder on a laptop: categories, the bouquet on its cloud, the flower cards and the total](docs/readme/builder-desktop.png) | ![The builder on a phone: the bouquet above a bottom sheet of flower cards](docs/readme/builder-mobile.png) |

## Features

- **3D bouquet builder** (react-three-fiber): up to six stems in fixed slots, cards that fly into
  the bouquet, drag a card onto a slot or a flower onto another to swap them, undo, a camera that
  orbits on desktop and a diorama view on phones. Every flower is a Blender model; colour variants
  share one model and only the petals are recoloured.
- **Presets**: save up to five bouquets, reopen them, order one again.
- **Checkout with real stock**: stock is kept per lot and sold first-in first-out, skipping lots
  that expire before the delivery date; every reservation runs in a MongoDB transaction and is
  given back to the same lots when an unpaid order expires.
- **Payments**: Stripe PromptPay with signed, idempotent webhooks (a mock provider for local
  development).
- **Accounts**: email confirmation, password reset, rotating refresh tokens in an httpOnly cookie,
  sessions shared across tabs.
- **Back office** (`/admin`): dashboard, orders and their status, customers, flowers and stock
  lots, wrapping paper and ribbons, saved presets, delivery fees, and the admin team with
  invitations.
- **Thai and English** everywhere (next-intl); Thai first, designed for a 375px phone first.
- **Prices are integers** (satang) and always recomputed by the server.

## Stack

|         |                                                                                                                                   |
| ------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Web     | Next.js (App Router), TypeScript, Tailwind CSS v4, next-intl, TanStack Query, Zustand, react-three-fiber + drei, GSAP             |
| API     | NestJS, Mongoose (MongoDB Atlas), Passport JWT, zod validation, Swagger (`/docs`, not in production), argon2, Stripe, Brevo email |
| Shared  | One package of zod schemas, types, error codes, limits, the pricing function and Bangkok date helpers, used by both apps          |
| 3D      | Blender models built from Python scripts, exported to compressed glTF                                                             |
| Tests   | Vitest + Testing Library (web), Jest with an in-memory MongoDB (api), Playwright end to end                                       |
| Tooling | pnpm workspaces, Turborepo, ESLint, Prettier                                                                                      |

## Project layout

```
apps/
  web/                     Next.js storefront, builder and back office
    app/                   routes (App Router): [locale]/(shop), [locale]/admin
    components/            React components: builder (3D scene), shop, admin, ui (shared pieces)
    i18n/                  next-intl setup: the th/en locales, localized routing and links
    messages/              translations, th.json and en.json
    lib/                   client logic: api client, auth, queries, builder rules, hero bouquets
    stores/                Zustand stores (the bouquet in progress, builder UI state)
    public/models/         flower, cloud and wrap models (.glb)
    e2e/                   Playwright tests
  api/                     NestJS api
    src/                   one module per area: auth, catalog, orders, payments, stock, admin, …
    src/seed/              demo catalogue and accounts
    test/                  api tests (in-memory MongoDB)
packages/
  shared/                  schemas, types, constants and pricing shared by web and api
assets/blender/            .blend sources and the scripts that build and export the models
docs/                      SPEC.md (the full specification, Thai), design notes
DESIGN.md                  the design system: colours, type, depth, motion, layout
```

## Running it locally

You need Node.js 22+, pnpm and a MongoDB database (a free MongoDB Atlas cluster works; it must be
a replica set, which Atlas always is, because stock changes use transactions).

```bash
pnpm install

cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

Fill in `apps/api/.env` — each variable is explained in the file:

- `MONGODB_URI`: your database, ending in `/bloom-builder-dev`
- `BREVO_API_KEY` and `EMAIL_FROM`: the api sends confirmation emails through Brevo and does not
  start without them
- the shop owner's account address (that account is always an admin)
- `SEED_*`: the demo admin and customer the seed creates

Payments use the mock provider by default (no Stripe account needed).

```bash
pnpm --filter api seed     # demo flowers, stock, wrapping options and accounts
pnpm dev                   # web on http://localhost:3000, api on http://localhost:4000
```

The api documentation is at http://localhost:4000/docs. `pnpm dev:lan` serves both apps to a phone
on the same Wi-Fi and prints the address to open.

## Tests

```bash
pnpm test                  # unit tests: shared, web (Vitest) and api (Jest, in-memory MongoDB)
pnpm lint && pnpm typecheck
pnpm --filter web e2e      # Playwright: starts its own api on a separate test database
```

The end-to-end suite derives its database from `MONGODB_URI` (`-dev` becomes `-test`) and refuses
to run against the development database.

## Deploying

Two Vercel projects from this repository: the web (`apps/web`) and the api (`apps/api`, NestJS as a
Vercel Function). The web forwards `/api/*` to the api, so the refresh cookie stays first-party.
Expired reservations are released on every stock read, plus an external cron every 5 minutes.
The step-by-step checklist (Atlas, Vercel, Blob, Brevo, Stripe, cron-job.org) and every
environment variable are in [docs/DEPLOY.md](docs/DEPLOY.md) (Thai).
