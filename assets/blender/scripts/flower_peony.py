"""Peony (M6.5, round 2: docs/design/refs/flowers/peony.png): a ring of big broad cupped guard
petals opened wide, a second smaller ring, and inside them a low, tight, round pom of short crumpled
petals pressed down (not a stacked pagoda) — wider than tall.

Built by build_flower.py (on flower_kit.py and flower_parts.py); the model contract is in its
docstring.
"""

import math
import random

from mathutils import Vector

import flower_kit as kit
from flower_kit import head_frame
from flower_parts import (
    hx,
    opts,
    rlayer,
    revolved_petals,
    floor_cone,
    fit_to_guide,
    shell_object,
    stem_and_neck,
    sepal_pieces,
    mats_for,
    leaves,
    validator,
    head_bottom_y,
)

# Petal's colour only matters in Blender (the web recolours it from flower.colorHex); Center is
# fixed and exported.
COLOURS = {"Petal": hx("#f2d0c4")}  # seedPalette.flowers.peony

PEONY_OUTLINE = ((0.18, 0.6), (0.5, 1.0), (0.8, 1.0), (0.98, 0.62))  # broad, a notch in the top
GUARD_OUTLINE = ((0.08, 0.6), (0.5, 1.0), (0.8, 1.0), (0.98, 0.62))  # as broad from low down: no gaps at the foot

OPTS = opts(
    seed=21,
    head_bottom=-0.66,
    scale=1.2,
    layer_turn=0.47,
    jitter=(0.08, 0.03, 0.06),  # crumpled
    layers=(
        # guard petals: the biggest, broad spoons opened wide, tips turning up into a shallow bowl
        rlayer(6, 0.16, 0.0, 0.98, 1.45, ((0, 1.3), (0.55, 1.08), (1, 0.78)), ((0, 0.0), (1, -0.08)), GUARD_OUTLINE, tip=(0.9, 0.0), bulge=0.06, tuck=0.1),
        # a second ring, smaller and more upright: the step between the guards and the pom
        rlayer(7, 0.14, 0.06, 0.62, 1.5, ((0, 1.05), (0.5, 0.72), (1, 0.36)), ((0, 0.0), (1, -0.05)), PEONY_OUTLINE, tip=(0.9, 0.0), bulge=0.05, tuck=0.1),
        # the pom: three layers of short petals curling in over each other, a low round ball
        rlayer(8, 0.12, 0.2, 0.56, 1.5, ((0, 0.72), (0.5, 0.25), (1, -0.3)), ((0, 0.0), (1, -0.02)), PEONY_OUTLINE, tip=(0.9, 0.0), bulge=0.05, tuck=0.12),
        rlayer(7, 0.08, 0.3, 0.46, 1.55, ((0, 0.45), (0.5, 0.02), (1, -0.55)), ((0, 0.0), (1, 0.0)), PEONY_OUTLINE, tip=(0.9, 0.0), bulge=0.04, tuck=0.14),
        rlayer(5, 0.03, 0.4, 0.34, 1.7, ((0, 0.2), (1, -0.75)), ((0, 0.0), (1, 0.0)), PEONY_OUTLINE, tip=(0.9, 0.0), bulge=0.04, tuck=0.16),
    ),
    floor=(0.46, 0.2),  # flower_parts.floor_cone under the pom (radius, rise × R)
    sepals=5,
    sepal_length=0.42,
    leaves=((-1.75, 0.7), (1.5, 0.72)),
    leaf_width=0.38,
    leaf_outline=((0.35, 1.0), (0.7, 0.62)),
    leaf_tilt=(0.4, 0.85),
)


def build(F, coll, kind="peony"):
    o = OPTS
    rng = random.Random(o["seed"])
    c, R = head_frame(F)
    axis = Vector((0.0, 1.0, 0.0))
    bottom = c + axis * (o["head_bottom"] * R)
    pieces = revolved_petals(F, o, rng, bottom, o["layers"], turn=o["layer_turn"])
    pieces.append(floor_cone(bottom, axis, o["floor"][0] * R, o["floor"][1] * R, rng))
    fit_to_guide(F, [pieces], o["fit_margin"])
    y0 = head_bottom_y(pieces)
    mats = mats_for(kind, COLOURS)
    petals, trees = kit.petals_object(f"{kind}_petals", coll, mats["Petal"], pieces, o["petal_thickness"] * R)
    stem = stem_and_neck(F, o, coll, mats["Stem"], f"{kind}_stem", Vector((0.0, y0 + 0.04 * R, 0.0)), 0.2 * R)
    sepals = shell_object(f"{kind}_sepals", coll, mats["Leaf"], sepal_pieces(F, o, rng, axis, Vector((0.0, y0 + 0.02 * R, 0.0)), 0.16 * R, o["sepals"], o["sepal_length"], droop=2.0, width=0.24), o["leaf_thickness"] * R)
    pts = kit.layout_points(petals)
    print(f"INFO head {2 * max(math.hypot(p.x, p.z) for p in pts) / (max(p.y for p in pts) - y0):.2f} × as wide as tall")
    parts = {"petals": petals, "stem": stem, "sepals": sepals, "leaves": leaves(F, o, coll, mats, kind)}
    return parts, o, validator(F, o, parts, trees, kind, (0.85, 1.0))
