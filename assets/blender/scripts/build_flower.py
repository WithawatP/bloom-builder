"""Low-poly flower models for the bouquet builder (docs/SPEC.md §7). M6.3: the tulip bud (here); M6.5:
every other flower in the shop, one file each (flower_rose.py, flower_peony.py, …) on the shared
pieces in flower_kit.py and flower_parts.py.

Run inside Blender (the MCP's execute-code tool, or `blender -b --python`):

    BB_ROOT = r"D:/Coding/bloom-builder"
    BB_FLOWERS = ["rose"]          # optional: only these (default: all)
    exec(open(BB_ROOT + "/assets/blender/scripts/build_flower.py", encoding="utf-8").read())

Every size comes from assets/blender/bouquet-layout.json (`flower`: stemLength, stemRadius,
headHeight, headRadius, leafZone, modelLeafBase); OPTS only hold shape choices, as fractions of
those. The model contract:

  - origin = the bottom of the stem; the head starts at y = stemLength, its axis +Y;
  - the petals (and the centre) inside the head guide: a headRadius sphere whose centre is
    headHeight / 2 above the head base, never higher than headHeight above it;
  - leaves from the middle of the stem (the layout's modelLeafBase × stemLength);
  - the faceted style (DESIGN.md §7): big uneven triangles folded along a few lines, never a
    grid of rings × spokes;
  - materials Petal (recoloured from flower.colorHex on the web), Leaf, Stem, Center (fixed);
    per flower they are named `<Role>.<kind>` in this .blend (export.py drops the suffix), Leaf and
    Stem are shared;
  - COLOR_0 = baked AO remapped to AO_LO..1, flat shading, no normals or UVs in the export.

Each flower lives in the collection `flower_<kind>.v<version>` (VERSIONS), exported as
`apps/web/public/models/flower_<kind>.v<version>.glb`: bump the version when a model changes so
browsers never keep the old file after a deploy (apps/web/.../available-models.ts lists the same
versions). Re-runnable: each run rebuilds the collections and their `_guides_flower_<kind>` and
saves assets/blender/flowers.blend.
"""

import importlib
import math
import os
import random
import sys

import bpy
from mathutils import Vector


def _root():
    given = globals().get("BB_ROOT")
    if given:
        return given
    here = os.path.dirname(os.path.abspath(__file__))  # noqa: F821 (set when run as a file)
    return os.path.normpath(os.path.join(here, "..", "..", ".."))


_scripts = os.path.join(_root(), "assets", "blender", "scripts")
if _scripts not in sys.path:
    sys.path.insert(0, _scripts)
import flower_kit as kit  # noqa: E402

importlib.reload(kit)
kit.BB_ROOT = _root()
import flower_parts  # noqa: E402

importlib.reload(flower_parts)

from flower_kit import TAU, polar, lerp_table, head_frame, mesh_object, solidify, finish, prism  # noqa: E402

# Model versions: the file name carries it (cache busting). Keep in step with AVAILABLE_MODELS in
# apps/web/components/builder/scene/models/available-models.ts.
VERSIONS = {
    "tulip": 2,
    "rose": 1,
    "peony": 1,
    "daisy": 2,
    "hydrangea": 2,
    "lily": 2,
    "sunflower": 1,
    "carnation": 2,
    "gypsophila": 2,
}

# Petal is recoloured on the web, so its colour only matters in Blender (seedPalette.flowers.tulip).
TULIP_COLOURS = {
    "Petal": kit.hex_srgb("#f0b58f"),  # seedPalette.flowers.tulip
    "Center": kit.hex_srgb("#4a3226"),  # themeColors.ink: dark stamens deep in the cup
}

OPTS = {
    "tulip": {
        "tri_budget": 3000,
        # --- head: 3 outer + 3 inner petals, each a folded diamond (the faceted style, DESIGN.md
        # §7): a fan of big uneven triangles round one centre vertex pushed out, so the fold lines
        # run base → tip and across the widest (tulip-note-facets.png). Heights are along the
        # guide sphere: centre ± this × headRadius.
        "cup_bottom": -0.95,
        "cup_top": 0.7,  # tips of the outer petals
        "cup_radius": 0.68,  # widest × headRadius
        # Radius of the cup along its height (0 = bottom, 1 = the tips), × cup_radius: a rounded
        # bottom, nearly straight sides, the tips barely leaning in (a bud, its mouth showing the
        # inner petals and the centre from above, tulip-5).
        "profile": ((0.0, 0.3), (0.2, 0.8), (0.42, 0.97), (0.74, 1.0), (1.0, 0.94)),
        # A petal's outline round its centre vertex: (height up the cup 0..1, half-width × the
        # petal's half-width) for the base, lower edge, widest, shoulder and tip.
        "outline": ((0.0, 0.0), (0.22, 0.95), (0.5, 1.0), (0.8, 0.72), (1.0, 0.0)),
        "centre_at": 0.5,  # the centre vertex: on the widest line (the cross fold)
        # Half-width at the widest (radians). Outer neighbours overlap by only ~10°: a big flat
        # facet sags ~15% between its corners, so a wider overlap would cut through the neighbour.
        "outer_half": 1.13,
        "inner_half": 0.95,
        # Inner petals sit right behind the outer ones, in the notches: radius × the outer at the
        # same height (~0.85 at the widest, 0.75 at the tips), their tips leaning in. Lower down
        # the outer petals' big facets sag most, so the inner ones are smaller and narrower there.
        "inner_scale": ((0.0, 0.66), (0.25, 0.66), (0.5, 0.82), (1.0, 0.75)),
        "inner_outline": ((0.0, 0.0), (0.22, 0.7), (0.5, 1.0), (0.8, 0.72), (1.0, 0.0)),
        "inner_top": 0.92,  # their tips a little lower than the outer ones
        "bulge": 0.07,  # the centre vertex stands out × radius: the folds
        # An inner petal's centre sits in the notch, right under the outer petals' overlap: no
        # bulge there, or it would push through them.
        "inner_bulge": 0.0,
        "tuck": 0.1,  # a petal's left edge tucks under its neighbour by this × radius
        # Seeded jitter, so no two facets tilt alike: radius × radius (centre, tip, right edge
        # only: the tucked left edge keeps its margin), height × cup height, angle (radians).
        "jitter": (0.04, 0.03, 0.06),
        "petal_thickness": 0.012,  # × headRadius
        "seed": 3,
        "spin": 0.15,  # radians: the outer petals turn a little off the front
        # --- receptacle: the green swelling under the cup, from just under the head base
        "receptacle_below": 0.1,  # starts this × leafZone under the head base
        # --- centre (seen from above through the opening)
        "pistil_radius": 0.12,  # × headRadius
        "pistil_top": -0.35,  # × headRadius from the sphere centre
        "stamens": 3,
        # --- stem: 5-sided, thinner than the layout's stem radius, one gentle bend
        "stem_sides": 5,
        "stem_radius": 0.7,  # × stemRadius
        "kink_at": 0.45,  # × stemLength
        "kink": 0.6,  # sideways × stemRadius
        # --- leaves: two, long and slender (tulip-1/3), from the middle of the stem (the layout's
        # modelLeafBase, one share of stemLength each), up and out to the left and right, their
        # tips no higher than the bottom third of the cup. Faceted: a midrib fold, 8 triangles.
        "leaves": (
            # (azimuth: 0 = front, length × headHeight)
            (-1.75, 1.05),
            (1.5, 0.92),
        ),
        "leaf_width": 0.18,  # widest (full width) × leaf length
        # Leaf outline along its length: (share of the length, half-width × the widest).
        "leaf_outline": ((0.3, 1.0), (0.65, 0.72)),
        "leaf_jitter": (0.03, 0.12),  # seeded: along × length, across × width
        "leaf_tilt": (0.25, 0.6),  # from vertical: lower half, upper half (curving out)
        "leaf_fold": 0.35,  # V fold along the midrib: edges raised × width
        # Blade turned about its spine (radians) from flat across the stem's side, so a leaf at
        # the side shows its face to the front camera, not its edge.
        "leaf_twist": 1.0,
        "leaf_tip_max": 1 / 3,  # leaf tips at most this × headHeight over the head base
        "leaf_reach_max": 1.3,  # leaves reach at most this × headRadius from the stem axis
        "leaf_thickness": 0.01,  # × headRadius
        "leaf_clear": 0.1,  # leaves keep this × headRadius off the cup
    }
}


# ---------------------------------------------------------------- tulip


def cup_radius_at(F, o, t):
    _, R = head_frame(F)
    return o["cup_radius"] * R * lerp_table(o["profile"], t)


def cup_y(F, o, t):
    c, R = head_frame(F)
    return c.y + R * (o["cup_bottom"] + (o["cup_top"] - o["cup_bottom"]) * t)


def petal(F, o, rng, phi, half, scale_tab, top, bulge, inner, outline):
    """One petal: the outline (base, lower edge, widest, shoulder, tip: up the left side, down
    the right) round a centre vertex that stands out, as a fan of 8 big triangles."""
    cup_h = cup_y(F, o, 1) - cup_y(F, o, 0)
    jr, jy, ja = o["jitter"]

    def point(t, offset, radial=1.0, jitter_r=False):
        tt = t * top
        r = lerp_table(scale_tab, t) * cup_radius_at(F, o, tt) * radial
        if jitter_r:
            # Inner petals only move in (they sit right behind the outer ones); an outer petal's
            # right edge, on top of its neighbour, only out; the rest either way.
            r *= 1 + jr * rng.uniform(-1.0 if jitter_r != "out" else 0.0, 0.0 if inner else 1.0)
        y = cup_y(F, o, tt) + (jy * cup_h * rng.uniform(-1, 1) if 0 < t < 1 else 0.0)
        return polar(phi + offset, r, y)

    left = [point(t, -w * half, 1 - o["tuck"]) for t, w in outline[1:-1]]
    right = [point(t, w * half, jitter_r="out") for t, w in outline[1:-1]]
    base = point(0.0, 0.0)
    tip = point(1.0, ja * rng.uniform(-1, 1), jitter_r=True)
    ring = [base] + left + [tip] + right[::-1]
    centre = point(o["centre_at"], ja * rng.uniform(-1, 1), 1 + bulge, jitter_r=True)
    verts = ring + [centre]
    c = len(ring)
    faces = [(c, (k + 1) % c, k) for k in range(c)]
    # Wind the fan so its normals point out of the cup (the solidify grows the shell inward).
    n = (verts[faces[0][1]] - verts[c]).cross(verts[faces[0][2]] - verts[c])
    if n.dot(Vector((math.sin(phi), 0.0, math.cos(phi)))) < 0:
        faces = [f[::-1] for f in faces]
    return verts, faces


def build_petals(F, o, coll, mat):
    """3 outer + 3 inner faceted petals. A petal's left edge tucks under its neighbour (each pair
    overlaps once, cyclically); the inner ones sit in the notches right behind the outer ones.
    Every petal is a closed thin shell. Returns (object, per-petal BVH trees for the overlap
    check, triangles per petal)."""
    rng = random.Random(o["seed"])
    layers = (
        (o["spin"], o["outer_half"], ((0.0, 1.0), (1.0, 1.0)), 1.0, o["bulge"], False, o["outline"]),
        (o["spin"] + math.pi / 3, o["inner_half"], o["inner_scale"], o["inner_top"], o["inner_bulge"], True, o["inner_outline"]),
    )
    pieces = []
    for spin, half, scale_tab, top, bulge, inner, outline in layers:
        for k in range(3):
            pieces.append(petal(F, o, rng, spin + k * TAU / 3, half, scale_tab, top, bulge, inner, outline))
    obj, trees = kit.petals_object("tulip_petals", coll, mat, pieces, o["petal_thickness"] * F["headRadius"])
    return obj, trees, len(pieces[0][1])


def build_center(F, o, coll, mat):
    """Pistil + a few stamens at the bottom of the cup (seen from above through the opening)."""
    c, R = head_frame(F)
    verts, faces = [], []
    y0 = cup_y(F, o, 0.04)
    y1 = c.y + o["pistil_top"] * R
    pr = o["pistil_radius"] * R
    prism(verts, faces, [(Vector((0, y0, 0)), pr), (Vector((0, y1, 0)), pr * 0.8)], 5)
    for k in range(o["stamens"]):
        a = o["spin"] + math.pi / 3 + k * TAU / o["stamens"]
        foot = polar(a, pr * 0.8, y0 + 0.3 * (y1 - y0))
        head = polar(a, pr * 2.4, y1 + 0.2 * R)
        prism(verts, faces, [(foot, pr * 0.35), (head, pr * 0.45)], 3, phase=a)
    obj = mesh_object("tulip_center", coll, verts, faces, mat)
    finish(obj)
    return obj


def validate_tulip(F, o, parts, trees):
    check = kit.Checker()
    S, R, H = F["stemLength"], F["headRadius"], F["headHeight"]
    hits = kit.overlaps(trees)
    check(not hits, f"no petal runs through another ({len(hits)} pairs touch: {hits})")
    kit.validate_common(F, o, parts, check, ("Petal.tulip", "Leaf", "Stem", "Center.tulip"), head_keys=("petals", "center"), width_range=(0.6, 1.0))
    leaves = kit.layout_points(parts["leaves"])
    # Leaves stay off the cup: at every leaf point inside the cup's height, the cup is narrower.
    gap = min(
        (math.hypot(p.x, p.z) - cup_radius_at(F, o, (p.y - cup_y(F, o, 0)) / (cup_y(F, o, 1) - cup_y(F, o, 0)))
         for p in leaves if cup_y(F, o, 0) <= p.y <= cup_y(F, o, 1)),
        default=1.0,
    )
    check(gap >= o["leaf_clear"] * R, f"leaves clear of the cup (closest {gap * 1000:.1f} mm)")
    return check.ok


def build_tulip(F, coll, key="tulip"):
    o = OPTS[key]
    mats = {
        "Petal": kit.get_mat("Petal.tulip", TULIP_COLOURS["Petal"], recoloured=True),
        "Center": kit.get_mat("Center.tulip", TULIP_COLOURS["Center"]),
        "Leaf": kit.get_mat("Leaf", kit.LEAF),
        "Stem": kit.get_mat("Stem", kit.STEM),
    }
    petals, trees, per_petal = build_petals(F, o, coll, mats["Petal"])
    print(f"INFO {per_petal} triangles per petal (before the thin shell doubles them)")
    parts = {
        "petals": petals,
        "center": build_center(F, o, coll, mats["Center"]),
        "stem": kit.build_stem(F, o, coll, mats["Stem"], "tulip_stem", (cup_y(F, o, 0.06), 0.85 * cup_radius_at(F, o, 0.06))),
        "leaves": kit.build_leaves(F, o, coll, mats["Leaf"], "tulip_leaves"),
    }
    return parts, o, lambda: validate_tulip(F, o, parts, trees)


# ---------------------------------------------------------------- build


def build(key):
    layout = kit.load_layout()
    F = dict(layout["flower"])
    # A kind drawn bigger than the shared head guide (bouquet-layout.ts HEAD_SCALE): its guide
    # sphere and height grow; in_bouquet() below still checks it against the real paper.
    # The leaves keep the shared sizes (leafHeadRadius / leafHeadHeight).
    s = F.get("headScale", {}).get(key, 1.0)
    F["leafHeadRadius"], F["leafHeadHeight"] = F["headRadius"], F["headHeight"]
    F["headRadius"] *= s
    F["headHeight"] *= s
    # Earlier names of this flower's collection (unversioned, or an older version).
    stale = [c.name for c in bpy.data.collections if c.name == f"flower_{key}" or c.name.startswith(f"flower_{key}.v")]
    for name in stale:
        kit.fresh_collection(name)  # empties it (objects and meshes) …
        bpy.data.collections.remove(bpy.data.collections[name])  # … then drops it
    coll = kit.fresh_collection(f"flower_{key}.v{VERSIONS[key]}")
    guides = kit.fresh_collection(f"_guides_flower_{key}")
    if key == "tulip":
        parts, o, validate = build_tulip(F, coll)
    else:
        # flower_<kind>.py (M6.5), reloaded so edits apply without restarting Blender
        module = importlib.reload(importlib.import_module(f"flower_{key}"))
        parts, o, validate = module.build(F, coll)
    kit.build_guides(F, o, guides)
    kit.bake_ao(list(parts.values()), F)
    ok = validate()
    rows, worst = kit.in_bouquet(layout, parts)
    for row in rows:
        print("BOUQUET", row)
    if worst > 0:
        ok = False
        print(f"FAIL through the paper wrap by {worst * 1000:.1f} mm (SPEC §7: nothing pierces the paper)")
    tris = sum(kit.triangles(ob) for ob in parts.values())
    print(("ALL PASS — " if ok else "SOME FAIL — ") + f"{key}: {tris} triangles, through the paper at most {worst * 1000:.1f} mm")
    return parts, ok


def main():
    path = kit.open_flowers_file(discard=bool(globals().get("BB_DISCARD")))
    results = {}
    for key in globals().get("BB_FLOWERS") or list(VERSIONS):
        _, results[key] = build(key)
    # The tulip's pre-M6.5 materials (plain Petal/Center) once nothing uses them.
    for name in ("Petal", "Center"):
        m = bpy.data.materials.get(name)
        if m and m.users == 0:
            bpy.data.materials.remove(m)
    kit.set_studio_cavity()
    for ob in bpy.context.view_layer.objects:
        ob.select_set(False)
    if globals().get("BB_SAVE", True):
        bpy.ops.wm.save_as_mainfile(filepath=path)
        print("saved", path)
    return results


main()
