"""Rose (M6.5, round 2: docs/design/refs/flowers/rose.png): a half-open bud — one spiral of curved
petals, each a little further out and more open than the one before it (the golden angle apart),
so from above the rims wind round a tight cone in the middle; the inner rims level, only the outer
few open a little with their rims rolled back — five sepals, a few thorns. One model for the pink, red and white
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
    tilted_axis,
    floor_cone,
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

# A petal: a curved sheet on a surface of revolution round the axis (flower_parts.rlayer), spanning
# ~130-160° — its sides go up to the corners, then the rim (left corner, a point between, the
# middle at the top), so the rim stays round in plan.
ROSE_OUTLINE = ((0.08, 0.62), (0.4, 0.92), (0.8, 1.0), (1.0, 0.55))  # wide from the foot: a round cup
ROSE_TIP = (1.0, 0.0)


def spiral(n, r=(0.03, 0.2), h=(0.36, 0.0), top=(1.2, 1.06), base_curl=(0.05, 1.1), mid_curl=(-0.04, 0.1), top_curl=(-0.08, 0.62), span=(0.46, 0.42), roll=(0.0, 0.26)):
    """n petals in one spiral, innermost first: petal k at share f = k / (n − 1) starts at radius
    r and height h (× R from the head's bottom point), its rim at height `top` (the inner ones level,
    the outer a little lower); its lean (radians from the axis) runs base_curl at the foot,
    mid_curl halfway, top_curl at the rim: the inner petals stand straight and lean in, the outer
    swell out at the foot, come back in at the waist and open a little at the rim (a goblet), spans `span` × 2π, and its
    rim rolls back by `roll` (× R). Each petal is its own rlayer of one, so the layers' turn (the
    golden angle) sets the spiral."""
    out = []
    for k in range(n):
        f = k / (n - 1)
        g = f ** 1.6  # the outer petals open, the inner stay closed
        lerp = lambda pair, t=f: pair[0] + (pair[1] - pair[0]) * t  # noqa: E731
        c0, cm, c1 = lerp(base_curl, g), lerp(mid_curl, g), lerp(top_curl, g)
        h0 = lerp(h)
        length = (lerp(top) - h0) / max(0.3, (math.cos(c0) + 2 * math.cos(cm) + math.cos(c1)) / 4)
        cover = lerp(span)  # rlayer: half-width = cover × π / count; span is the full share of 2π
        out.append(rlayer(1, lerp(r), h0, length, cover, ((0, c0), (0.5, cm), (1, c1)), ((0, 0.0), (0.7, 0.0), (1, lerp(roll, g))), ROSE_OUTLINE, tip=ROSE_TIP, bulge=0.03, tuck=0.06))
    return tuple(out)


OPTS = opts(
    seed=11,
    head_bottom=-0.86,  # the petals' bottom point on the axis, × R from the guide centre
    scale=1.1,  # drawn × this (then fit to the guide)
    layer_turn=2.4,  # radians between one petal and the next: the golden angle, a spiral
    tilt=0.32,  # the head leans this far toward the front (radians), so the spiral shows from the bouquet camera
    layers=spiral(12),
    jitter=(0.03, 0.02, 0.03),
    floor=(0.22, 0.2),  # flower_parts.floor_cone in the middle (radius, rise × R): no green from above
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
    pieces = revolved_petals(F, o, rng, bottom, o["layers"], turn=o["layer_turn"], tilt=o["tilt"])
    pieces.append(floor_cone(bottom, tilted_axis(o["tilt"]), o["floor"][0] * R, o["floor"][1] * R, rng))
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
    return parts, o, validator(F, o, parts, trees, kind, (0.75, 1.0))
