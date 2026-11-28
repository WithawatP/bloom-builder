"""Rose (M6.5): petals wrapped in a spiral — a tight bud in the middle, each layer out opening
further with its rim rolled back — five sepals, a few thorns. One model for the pink, red and white
roses (rose_pink / rose_red / rose_white share it; Petal is recoloured on the web).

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
    fit_to_guide,
    shell_object,
    stem_and_neck,
    blob,
    sepal_pieces,
    mats_for,
    leaves,
    validator,
    head_bottom_y,
)

# Petal's colour only matters in Blender (the web recolours it from flower.colorHex); Center is
# fixed and exported.
COLOURS = {"Petal": hx("#e2a49c")}  # seedPalette.flowers.rosePink (the web also draws roseRed, roseWhite)

ROSE_OUTLINE = ((0.25, 0.55), (0.6, 0.92), (0.86, 1.0), (1.0, 0.62))  # obovate: widest high up
ROSE_TIP = (0.97, 0.0)  # a broad top, its corners rolled back (cup)

OPTS = opts(
    seed=11,
    head_bottom=-0.62,  # the petals' bottom point on the axis, × R from the guide centre
    scale=1.3,  # the layers below are drawn × this (then fit to the guide)
    layer_turn=2.4,  # each layer turns by about the golden angle: a spiral
    layers=(
        # the bud: three petals wrapped tight round the middle, leaning in
        rlayer(3, 0.03, 0.3, 0.48, 1.6, ((0, -0.02), (1, -0.08)), ((0, 0.0), (1, 0.06)), ROSE_OUTLINE, tip=ROSE_TIP, tuck=0.15),
        rlayer(4, 0.07, 0.22, 0.52, 1.55, ((0, 0.15), (1, 0.5)), ((0, 0.0), (0.6, 0.02), (1, 0.22)), ROSE_OUTLINE, tip=ROSE_TIP, tuck=0.12),
        # each layer out opens further, its rim lower and rolled back: bands round a low cup
        rlayer(5, 0.12, 0.14, 0.62, 1.5, ((0, 0.35), (0.6, 0.55), (1, 0.95)), ((0, 0.0), (0.6, 0.02), (1, 0.28)), ROSE_OUTLINE, tip=ROSE_TIP, tuck=0.1),
        rlayer(5, 0.16, 0.06, 0.7, 1.45, ((0, 0.6), (0.6, 0.8), (1, 1.25)), ((0, 0.0), (0.6, 0.02), (1, 0.28)), ROSE_OUTLINE, tip=ROSE_TIP, bulge=0.05, tuck=0.1),
        rlayer(5, 0.2, 0.0, 0.7, 1.45, ((0, 0.85), (0.6, 1.05), (1, 1.45)), ((0, 0.0), (0.6, 0.02), (1, 0.28)), ROSE_OUTLINE, tip=ROSE_TIP, bulge=0.05, tuck=0.1, phase=0.6),
    ),
    sepals=5,
    sepal_length=0.55,  # × R
    thorns=((0.22, 0.5), (0.62, 2.7), (0.8, 4.4)),  # (share of stemLength, azimuth)
    leaves=((-1.75, 0.68), (1.45, 0.7)),
    leaf_width=0.44,
    leaf_outline=((0.32, 1.0), (0.7, 0.68)),
    leaf_tilt=(0.4, 0.85),
    leaf_twist=1.1,
    leaf_reach_max=1.3,
)


def build(F, coll, kind="rose"):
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
    # receptacle (hip) under the petals, sepals folded down from it
    attach = Vector((0.0, y0 + 0.02 * R, 0.0))
    sr = o["stem_radius"] * F["stemRadius"]
    thorns = []
    for share, az in o["thorns"]:
        out = Vector((math.sin(az), 0.0, math.cos(az)))
        foot = Vector((0.0, share * F["stemLength"], 0.0)) + out * (sr * 0.7)
        tip = foot + (out * 1.0 + Vector((0, 0.55, 0))).normalized() * (sr * 1.6)
        tv, tf = [], []
        kit.tube(tv, tf, [foot, tip], [sr * 0.55, sr * 0.05], 3, phase=az, cap_top=True)
        thorns.append((tv, tf))
    hip = blob(Vector((0.0, y0 - 0.02 * R, 0.0)), (0.2 * R, 0.16 * R), axis, rng, rings=((0.3, 5),))
    stem = stem_and_neck(F, o, coll, mats["Stem"], f"{kind}_stem", attach - Vector((0, 0.12 * R, 0)), 0.17 * R, extra=thorns + [hip])
    sepals = shell_object(f"{kind}_sepals", coll, mats["Leaf"], sepal_pieces(F, o, rng, axis, Vector((0.0, y0 + 0.01 * R, 0.0)), 0.16 * R, o["sepals"], o["sepal_length"]), o["leaf_thickness"] * R)
    parts = {"petals": petals, "stem": stem, "sepals": sepals, "leaves": leaves(F, o, coll, mats, kind)}
    return parts, o, validator(F, o, parts, trees, kind, (0.8, 1.0))
