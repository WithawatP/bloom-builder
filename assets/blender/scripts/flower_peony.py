"""Peony (M6.5): many layers of broad, cupped, notched petals — guard petals out then up, each
layer in more upright, the middle crumpled — a full round pom.

Built by build_flower.py (on flower_kit.py and flower_parts.py); the model contract is in its
docstring.
"""

import random

from mathutils import Vector

import flower_kit as kit
from flower_kit import head_frame
from flower_parts import (
    hx,
    opts,
    rlayer,
    revolved_petals,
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

OPTS = opts(
    seed=21,
    head_bottom=-0.78,
    scale=1.32,
    layer_turn=0.47,
    jitter=(0.1, 0.03, 0.06),  # crumpled
    layers=(
        # guard petals out then up (spoons), each layer in more upright, the middle crumpled in
        rlayer(6, 0.12, 0.0, 0.72, 1.45, ((0, 1.35), (0.5, 1.0), (1, 0.55)), ((0, 0.0), (1, -0.04)), PEONY_OUTLINE, tip=(0.9, 0.0), bulge=0.05, tuck=0.1),
        rlayer(7, 0.12, 0.1, 0.7, 1.45, ((0, 1.1), (0.5, 0.75), (1, 0.35)), ((0, 0.0), (1, -0.03)), PEONY_OUTLINE, tip=(0.9, 0.0), bulge=0.05, tuck=0.1),
        rlayer(8, 0.1, 0.22, 0.66, 1.45, ((0, 0.85), (0.5, 0.5), (1, 0.15)), ((0, 0.0), (1, -0.02)), PEONY_OUTLINE, tip=(0.9, 0.0), bulge=0.05, tuck=0.1),
        rlayer(8, 0.08, 0.34, 0.58, 1.5, ((0, 0.6), (0.5, 0.3), (1, -0.05)), ((0, 0.0), (1, 0.0)), PEONY_OUTLINE, tip=(0.9, 0.0), bulge=0.05, tuck=0.12),
        rlayer(7, 0.05, 0.45, 0.48, 1.55, ((0, 0.35), (1, -0.25)), ((0, 0.0), (1, 0.0)), PEONY_OUTLINE, tip=(0.9, 0.0), bulge=0.04, tuck=0.14),
        rlayer(5, 0.02, 0.55, 0.36, 1.6, ((0, 0.1), (1, -0.4)), ((0, 0.0), (1, 0.0)), PEONY_OUTLINE, tip=(0.9, 0.0), bulge=0.04, tuck=0.16),
    ),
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
    fit_to_guide(F, [pieces], o["fit_margin"])
    y0 = head_bottom_y(pieces)
    mats = mats_for(kind, COLOURS)
    petals, trees = kit.petals_object(f"{kind}_petals", coll, mats["Petal"], pieces, o["petal_thickness"] * R)
    stem = stem_and_neck(F, o, coll, mats["Stem"], f"{kind}_stem", Vector((0.0, y0 + 0.04 * R, 0.0)), 0.2 * R)
    sepals = shell_object(f"{kind}_sepals", coll, mats["Leaf"], sepal_pieces(F, o, rng, axis, Vector((0.0, y0 + 0.02 * R, 0.0)), 0.16 * R, o["sepals"], o["sepal_length"], droop=1.5, width=0.24), o["leaf_thickness"] * R)
    parts = {"petals": petals, "stem": stem, "sepals": sepals, "leaves": leaves(F, o, coll, mats, kind)}
    return parts, o, validator(F, o, parts, trees, kind, (0.85, 1.0))
