# Builder — notes from Figma

Source: Figma file `IFzOmejMR0I1MOiXVewFsl`, frames **Builder — Desktop 1440** (node `3:128`) and
**Builder — Mobile 390** (node `3:740`). Read once each with `get_design_context` (M3, 2026-11-16).
Where Figma and `DESIGN.md` disagree, **DESIGN.md wins** (table at the end).

## Desktop (1440 frame → implemented for the desktop layout: ≥ 1024px and landscape, `desk:`)

```
Header      pt 28 · pb 12 · px 44   logo box 44 (radius 16, shadow-sm) + h1 "ห้องจัดช่อ" 24/500
                                     right: Preset chip (sky 34px circle + "Preset 2 / 5") · user button 46
Main        pt 8 · px 44 · gap 32 · flex row, fills the height
  Category rail   column, gap 24, py 16 · bubble 60 (selected: cloud + shadow-md) · label 13 (500 / 400)
  Stage           flex 1, centred column, gap 10: stem counter → bouquet (380×532 stand-in) → caption 12
                  "ลากดอกเพื่อจัดตำแหน่ง"
  Tools           column, gap 16, vertically centred · round 50px (rotate / reset view / undo)
  Panel           cloud-2, radius 36, pt 24 · pb 28 · px 26, gap 20 · header h2 20/500 + caption 12
                  "ราคาต่อก้าน" · grid 4 cols, tile 96, col gap 16, row gap 18 (≈ 484px wide)
Footer      pt 20 · pb 34 · px 44, right-aligned Total bar 290×104
```

Flower tile: square 96, radius 26, thumbnail 66 · name 12 muted (truncate) · price 13/500 ink.
In bouquet: 2px olive ring + shadow-md + ✓ badge 26 (olive, 2px cloud border). Sold out: cloud-2,
no shadow, faded picture, "หมดชั่วคราว" 13/500 danger.

Total bar: peach capsule (pl 6 · pr 76 · py 6 = 60 tall) with a 48px cloud chip (flower icon +
olive count badge 22 at −6/−6), "รวม", "฿390" 27/600 price · cart button 96 (cloud-2, 4px cloud
border, shadow-lg) overlapping the right end, cart icon 32 + "สั่งซื้อ" 14/500.

Stem counter: cloud pill, pl 16 · pr 20 · py 8, gap 12 · six 8px dots (ink / line) + "5 / 6 ก้าน" 14/500.

## Mobile (390 frame → designed at 375 first)

```
Header        pt 18 · pb 8 · px 18   logo box 38 + h1 20/500 · user button 44
Category row  pt 8 · px 24, space-between · bubble 48 · label 13
Stage         flex 1 · stem counter → bouquet (208×291 stand-in) · tools float right (x 332, 44px,
              gap 12: rotate, reset view)
Bottom sheet  cloud-2, top radius 32, pt 20 · px 18, gap 14 · header h2 17/500 + caption 12
              tiles 74 (thumbnail 46), gap 10, one row · Total bar = desktop × 0.8, centred, pb 22
```

## Implementation choices

- Layout is a CSS grid with named areas (`components/builder/BuilderView.tsx`): the mobile
  layout (phones and portrait iPads) `rail / stage / panel / total`, the desktop layout (≥ 1024px
  landscape) `rail | stage | tools | panel` with the total bar under the panel. There is no tablet
  layout (dropped in M3.3); `md:` only scales the mobile layout up (96px cards, capped widths).
- The scene row is `minmax(40dvh, 1fr)` on phones, so the scene is always ≥ 40% of the height
  (DESIGN.md §9). Viewports ≤ 720px tall (`short:` variant) hide category labels visually (kept for
  screen readers) and tighten a few gaps — 375×667 fits without scrolling.
- Tiles scroll sideways in one row in the mobile layout (SPEC §6 carousel), 4-column grid on desktop.
- The builder has its own compact header (`BuilderHeader`); the site header hides on `/builder`.
- Flower thumbnails are the Figma SVGs (`apps/web/public/thumbnails/flower_<modelKey>.svg`).
  A flower without a bundled thumbnail or `thumbnailUrl` gets the generated `LowPolyFlower`.
  The lily SVG had the sold-out fade baked in (`opacity .35`); it was removed because the tile
  applies the sold-out style itself.
- Icons are the Figma line icons redrawn with `currentColor` (`components/builder/icons.tsx`) so
  selected / muted tints work; the bin and ✓ come from lucide-react.
- Paper / ribbon tiles show a small faceted swatch in the option colour and act as radios.

## Figma vs DESIGN.md — DESIGN.md applied

| Item                   | Figma                                 | Implemented (DESIGN.md)                                           |
| ---------------------- | ------------------------------------- | ----------------------------------------------------------------- |
| In-bouquet ring        | `border: 2px olive` + drop shadow     | `inset 0 0 0 2px olive` ring + shadow-md (§4: no border + shadow) |
| ✓ badge overhang       | 6px right / 10px top                  | 8px (§6)                                                          |
| Total price font       | Mitr SemiBold 27                      | Lexend 600 26 via the font stack, tabular-nums (§3: Mitr ≤ 500)   |
| "รวม" label            | 17/500                                | 16/500 (§6)                                                       |
| Mobile total bar       | desktop × 0.8 (capsule 48, cart 76.8) | capsule 50, cart 76 (§6)                                          |
| Bottom sheet shadow    | `0 -12px 16px`                        | `shadow-sheet` = `0 -12px 32px` (§6)                              |
| Mobile logo box radius | 16                                    | 14 (§5 icon box on phones)                                        |
| Shadows                | Figma drop-shadow approximations      | `float-sm` / `float-md` / `float-lg` tokens                       |

## Other differences (product decisions for M3)

- **Preset chip** ("Preset 2 / 5", M3.4) sits in the builder header next to a Save button (phones:
  "บันทึก 2/5" on the button, no separate chip). The Presets tab lists the saved bouquets
  (`components/builder/presets/PresetList.tsx`, also used by /account/presets): a sideways row of
  compact cards on phones, a column on desktop; each card has a 2-3-1 preview, name, stems,
  today's price, status chip, Open and a "…" menu (`components/ui/Menu.tsx`, fixed to the viewport
  so scrolling rows never clip it) for rename / overwrite / delete.
- **Language switch** is in the builder header from 768px up (not in Figma), so the language can
  still be changed on this page.
- **Undo and bin on phones**: the mobile frame has only rotate + reset; the prompt asks for undo, and
  removing a stem needs the bin (tap a stem in the scene, then the bin), so phones get all four.
- **Count badge**: when a flower is in the bouquet more than once, the olive badge shows the count
  instead of ✓ (repeats are allowed, SPEC A1).
- **Below the total bar**: "ยังไม่รวมค่าส่ง" (the preview has no delivery fee yet), or the reason
  ordering is disabled.
- The desktop drag hint also mentions removing ("แตะดอกแล้วกดถังขยะเพื่อเอาออก").

## 3D scene (M3, reworked in M3.1 and M3.2)

- `components/builder/scene/`: `BuilderScene` (Canvas, lights, the bouquet's shadow, blob shadows, floating bouquet),
  `CameraRig` + `camera-config.ts` (every camera / drift value), `use-bob.ts` (drift),
  `wrap/` (wrap model loader + procedural paper/ribbon fallback for both sizes), `Props` (cloud pedestal,
  ribbon, colour tween), `BouquetStems` (slots, flight, swap by tap/drag, leaves) and `models/`
  (registry, procedural flowers, glTF loader). Loaded with `next/dynamic` (`ssr: false`) behind a
  WebGL check and an error boundary; a cloud-2 skeleton shows while it loads.
- **Slots, not free placement (M3.1)**: stems are `{ id, flowerId, slot }` with six fixed slots
  (`lib/builder/slots.ts`); the reference geometry — head positions, cone sizes, stem poses — is in
  `lib/builder/bouquet-layout.ts`, with unit tests that every stem stays inside the paper. 1–3
  stems render as the small wrap from the slots' reading order, so growing/shrinking never rewrites
  state. Filler greenery (M6.4, `lib/builder/fillers.ts` → `scene/Fillers.tsx`) surrounds the heads
  of every bouquet and fills each empty slot of a large one with 2–3 sprigs; an empty slot keeps an
  invisible target at its head for taps and drops (the sprigs never take pointer events).
- **2-3-1 layout (M6.4 round 2)**: two heads at the back (0, 1), three across the middle (2, 3, 4 —
  3 level with its row, a hair behind), one in front (5); `FILL_ORDER` = [3, 0, 1, 5, 2, 4]. The
  round-1 dome and variant A are gone. Filler sprigs are seeded per sprig from the flowers in the
  spots next to it (`near`), so adding or removing a stem changes only the greenery beside it.
- **Heads in the mouth, stems out of sight (M3.2)**: positions are head bases. Front rows start
  just inside the paper edge, the top row at the edge, under a taller back sheet (`backdropY`).
  `STEM_LENGTH` is derived (shortest neck-to-head distance − margin, now 0.13), so every stem
  ends inside the cone above the neck; the tail is closed. Tests check each rule.
- **Blender reference**: `pnpm layout:export` writes `assets/blender/bouquet-layout.json` from
  `layoutReference()`; a test fails when the two differ.
- **Arranging**: drag a flower onto another = swap, onto leaves = move, elsewhere = glide back; tap
  one then another = swap; a slot picker (shown on keyboard focus) does the same with Enter.
- **Layout and camera (M3.2, M3.3)**: `lib/builder/layout-mode.ts` picks desktop (≥ 1024px
  landscape) or mobile (everything else, portrait iPads included). Tailwind uses the `desk:`
  custom variant (same query, kept in sync by a test; extra parentheses so `not-desk:` stays valid
  CSS) instead of `lg:` in the builder. The desktop camera orbits 360° (tilt 55°–90° from
  vertical, zoom 0.75–1.3×), "rotate" = +90°; the mobile layout keeps ±25° / ±10° and
  0° → +25° → −25°.
- **Stem counter**: dots over the scene on desktop. In the mobile layout a 44px vertical capsule
  (icon + "4/6") shares one overlay row with the tool buttons (`items-center`, counter left, tools
  right), so both line up at any size; the row is `pointer-events-none` except the buttons.
- **Floating bouquet**: 0.04 above the cloud. The slow drift runs on desktop only and stops in a
  hidden tab or after 8 s without interaction, so the demand-driven canvas stops drawing.
- **Lights (M6.4, studio; round 2 more contrast)**: a near-white key (`#fff8f2`, 1.12; hemisphere 0.8) from above the front-left, a faint
  neutral fill from the back-right and a strong neutral hemisphere (white sky, light warm-grey
  ground), so contrast is low and shaded faces stay light grey while the facets still step
  through 3–4 tones. Shadows under the bouquet's foot and under the cloud are soft blob textures
  (warm grey, no tone mapping); drei ContactShadows was dropped — its render target is cleared to
  the canvas's cream, so it drew as a translucent cream sheet over the cloud. Every value is a token (DESIGN.md §7 → `sceneLighting`, `sceneColors`).
- **Colour pipeline**: three's colour management is on (hex → linear, sRGB output). Rendering
  uses **Khronos PBR Neutral** tone mapping (exposure 1.1): compared in `pnpm shots --query=toneMapping=…`,
  no tone mapping clipped the lit side channel by channel (warm greys went yellow/orange, white
  burnt out), ACES shifted hues and greyed the paper, AgX muddied everything; Neutral keeps each
  `colorHex` hue and rolls highlights off. The light intensities are DESIGN.md's legacy units
  × `LIGHT_UNIT_SCALE = 2.4` (three r155+ physical units). The M3 compensations are gone: the
  cloud uses its colours as they are; the hydrangea keeps its saturation boost.
- **Real-time shadow (M6.4 round 2)**: the key light casts a shadow inside the bouquet only (an
  orthographic shadow camera fitted round it, PCF with radius 4 — three removed PCFSoftShadowMap —
  intensity 0.55, map 1024 / 512 in the mobile layout). Flowers and greenery cast and receive, the
  paper receives. Measured with `pnpm shots -- --fps`: 60 fps desktop and mobile on an RTX 3060
  (vsync); with SwiftShader (software, a weak-GPU stand-in) ~29 fps with shadows, ~37–38 without.
- **Cloud (M6.4 round 2)**: `CloudModel.tsx` loads `/models/cloud.glb` (the M3 procedural pedestal
  is the loading stand-in); the bouquet stands on its flat top and both drift together; a blob
  ground shadow under it shrinks/fades with the drift. The inner floor of the wraps is at a third of
  the bouquet's height (`floor_share`), so the leaves and greenery show.
- **Light test**: `?lightTest=1` (development builds) swaps the bouquet for a `#bfbfbf` and a
  white sphere; `pnpm shots` measures them into `light-test.json` (grey lit side R−B ≤ 8, white
  lit side below 255, its shaded side light grey).
- **Framing**: the camera distance fits the floating bouquet + pedestal for the stage's aspect ratio
  and, on desktop, uses a view offset so the bouquet sits below the stem counter. The drag hint is below the
  canvas, never over the pedestal.
- **Models**: `models/available-models.ts` lists modelKeys with a Blender `.glb`
  (`/models/flower_<modelKey>.glb`). The tulip is in (M6.3, `assets/blender/scripts/build_flower.py`
  → `flowers.blend`); `FLOWER_MODEL_ALIASES` in `registry.ts` lets `tulip_white` share its file
  (`GltfFlower` recolours the `Petal` material from `colorHex`, clones materials per stem, turns on
  vertex-colour AO, and the files are preloaded). Every other flower still uses its procedural
  placeholder (rose / peony / tulip / daisy / lily / hydrangea / generic, from the modelKey). Procedural heads
  are scaled per variant to 0.08–0.12 wide and ≤ 0.1 tall, with two short leaves within 0.03 under
  the head. `AVAILABLE_WRAP_MODELS` does the same for `/models/wrap_<size>.glb` (paper + bow):
  `GltfWrap` recolours the `Paper` / `PaperInner` / `Ribbon` materials, enables vertex-colour AO
  and clones materials per instance. Both wrap models are in (`wrap_large.glb`, `wrap_small.glb`,
  built by `assets/blender/scripts/build_wrap.py`, exported by `assets/blender/export.py`, then
  `pnpm models:compress` and `pnpm models:check`); they are preloaded so the 3 ↔ 4 stem swap never
  shows the procedural wrap, which remains the fallback for a size without a file. The optional
  `Stems` material (stem ends deep in the open bottom, seen only from below) keeps its colour.
  Since M6.4 the paper and bow are faceted (`facet_sheet()` and `ribbon_strip(facet=…)` in
  `build_wrap.py`): the same approved surfaces cut into big uneven triangles.
- **Fillers**: every sprig's stem runs on down its axis to just under the inner floor (`floorY` in
  `bouquet-layout.ts`, shared with `build_wrap.py` via the JSON), so no stem end floats; an anchor
  may be longer (`scale`) to carry its leaves lower. `/models/filler_<kind>.glb` (eucalyptus, fern, dusty miller; `build_filler.py` →
  `fillers.blend`), listed in `AVAILABLE_FILLER_MODELS`, preloaded, sharing geometry and materials
  between sprigs (colours fixed from `sceneColors.filler`); a kind without a file gets a simple
  procedural sprig.
- **Review pack**: `pnpm shots` (`apps/web/scripts/shots.mjs`, Playwright) saves fixed shots to
  `docs/review/<branch>/` (gitignored) with the api stubbed and the bouquet set through the
  development-only `window.__bbDebug` (`scene/SceneDebug.tsx`); `--tag`, `--only`, `--query`
  (e.g. `toneMapping=aces`). `pnpm --filter web montage` builds side-by-side sheets.

## Presets (M3.4)

- Data: `lib/queries/presets.ts` (`/me/presets`), each preset with `availability` from the api.
- Loading: `lib/builder/presets.ts` `presetToBouquet` (unit-tested) → `builder-store.loadBouquet` (one
  undo step); `presets/usePresetLoader.tsx` confirms first when the bouquet is not empty and toasts
  what was left out (sold-out / short flowers) or replaced (discontinued paper/ribbon).
- The bouquet in progress is persisted in sessionStorage (`bb_bouquet`: stems, paper, ribbon) and
  rehydrated after mount (`rehydrateBouquet`), so login round trips and reloads keep it.
- e2e: `pnpm --filter web e2e` (Playwright: its own api on :4200 against the Atlas test database,
  the web dev server is shared; registers a fresh customer per run): sign in → arrange → save → clear → load → delete, desktop and mobile.
  Review screenshots: `SCREENS=1 pnpm --filter web e2e screens` (one spec for every area, `-g presets` for one) → `docs/review/<branch>/screens/presets/`.
- (M4) Each card also has **Order this bouquet**: in the builder it loads the preset (same
  confirm/skip toasts) and then starts the Order flow with `sourcePresetId`; on /account/presets it
  goes to `/builder?preset=:id&order=1`. Disabled when no stem can be added today.

## Checkout (M4)

- Order button (`useStartOrder`): clears the stem selection, waits two frames (600 ms more after a
  preset load so the fade-in finishes), then `captureBouquetSnapshot` — `SnapshotCapture` renders one
  800×800 frame from the standard front camera (`fitDistance(1)`, `BASE_POLAR`, azimuth 0) by
  resizing the drawing buffer for that render only, so the visitor's own view never moves. Without
  WebGL a flat 2D picture stands in. The snapshot goes to sessionStorage (`bb_checkout`), the bouquet
  is already in `bb_bouquet`.
- `/checkout`: the price shown uses the shared pricing function with the address's zone fee (display
  only; the api recomputes). Addresses are added in place with `AddressFormModal` (`onSaved` picks
  the new one) instead of a round trip to /account/addresses.
- `/orders/:id` is also the payment screen: `bb_payment` holds what GET /me/orders/:id does not give
  (mock payment id / Stripe client secret). Paid → success banner, builder stems cleared (paper and
  ribbon kept); expired → retry, the bouquet stays.
- e2e (test database): `e2e/checkout.spec.ts` (success → /orders, failure → stock back);
  `SCREENS=1 … e2e screens -g checkout` writes `docs/review/<branch>/screens/checkout/`.
