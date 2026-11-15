# Builder — notes from Figma

Source: Figma file `IFzOmejMR0I1MOiXVewFsl`, frames **Builder — Desktop 1440** (node `3:128`) and
**Builder — Mobile 390** (node `3:740`). Read once each with `get_design_context` (M3, 2026-11-16).
Where Figma and `DESIGN.md` disagree, **DESIGN.md wins** (table at the end).

## Desktop (1440 frame → implemented from `lg` / 1024px)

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

- Layout is a CSS grid with named areas (`components/builder/BuilderView.tsx`): phones
  `rail / stage / panel / total`, tablets (768–1023) a vertical rail beside stage-over-panel
  (DESIGN.md §9), desktop `rail | stage | tools | panel` with the total bar under the panel.
- The scene row is `minmax(40dvh, 1fr)` on phones, so the scene is always ≥ 40% of the height
  (DESIGN.md §9). Viewports ≤ 720px tall (`short:` variant) hide category labels visually (kept for
  screen readers) and tighten a few gaps — 375×667 fits without scrolling.
- Tiles scroll sideways in one row on phones and tablets (SPEC §6 carousel), 4-column grid on desktop.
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

- **Preset chip** ("Preset 2 / 5") is not shown — presets are not built yet; the Preset tab shows
  "coming soon".
- **Language switch** is in the builder header from tablet up (not in Figma), so the language can
  still be changed on this page.
- **Undo and bin on phones**: the mobile frame has only rotate + reset; the prompt asks for undo, and
  removing a stem needs the bin (tap a stem in the scene, then the bin), so phones get all four.
- **Count badge**: when a flower is in the bouquet more than once, the olive badge shows the count
  instead of ✓ (repeats are allowed, SPEC A1).
- **Below the total bar**: "ยังไม่รวมค่าส่ง" (the preview has no delivery fee yet), or the reason
  ordering is disabled.
- The desktop drag hint also mentions removing ("แตะดอกแล้วกดถังขยะเพื่อเอาออก").

## 3D scene (M3)

- `components/builder/scene/`: `BuilderScene` (Canvas, lights, contact shadow), `CameraRig`,
  `Props` (cloud pedestal, paper cone, ribbon), `BouquetStems` (flight, drag, selection) and
  `models/` (registry, procedural flowers, glTF loader). Loaded with `next/dynamic` (`ssr: false`)
  behind a WebGL check and an error boundary; a cloud-2 skeleton shows while it loads.
- **Light units**: DESIGN.md §7 intensities (hemisphere 1.1, directional 1.4) are in three's legacy
  units. three.js r155+ uses physically based units (≈ π× darker), so the scene multiplies them by
  `LIGHT_UNIT_SCALE = 2.4` (a little under π so the cream pedestal does not clip to white).
  Rendering is `flat` (no tone mapping) so catalogue colours stay true to their hex.
- **Framing**: the camera distance fits the bouquet + pedestal for the stage's aspect ratio and
  uses a view offset so the bouquet sits between the stem counter (top) and the drag hint (bottom).
  Orbit ±25° / ±10°, zoom 0.7–1.25× of the fitted distance, no pan. "Rotate" steps 0° → +25° → −25°.
- **Stem transforms** are stored like `presets.stems` (position = bottom of the stem, rotation in
  radians). The Euler order is `XZY` (`STEM_EULER_ORDER`): spin about the stem first, then the
  outward lean — keep it when presets/snapshots restore a bouquet.
- **Models**: `models/available-models.ts` lists modelKeys with a Blender `.glb`
  (`/models/flower_<modelKey>.glb`); it is empty, so every flower uses its procedural placeholder
  (rose / peony / tulip / daisy / lily / hydrangea / generic, from the modelKey).
