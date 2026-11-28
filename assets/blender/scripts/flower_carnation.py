"""Carnation (M6.5): frilled, toothed petals in a ruffled dome on a long green calyx with teeth.

Built by build_flower.py (on flower_kit.py and flower_parts.py); the model contract is in its
docstring.
"""

import math
import random

from mathutils import Vector

import flower_kit as kit
from flower_kit import TAU, frame_axes, head_frame
from flower_parts import (
    hx,
    opts,
    rlayer,
    tilted_axis,
    revolved_petals,
    fit_to_guide,
    shell_object,
    stem_and_neck,
    mats_for,
    leaves,
    validator,
)

# Petal's colour only matters in Blender (the web recolours it from flower.colorHex); Center is
# fixed and exported.
COLOURS = {"Petal": hx("#e595a6")}  # seedPalette.flowers.carnation

# Toothed top edge: the outline zigzags along the top of the petal (the frill).
CARNATION_OUTLINE = ((0.3, 0.42), (0.68, 0.92), (0.88, 1.0), (0.97, 0.74), (0.9, 0.5), (1.0, 0.26))

OPTS = opts(
    seed=71,
    tilt=0.12,
    calyx=(0.2, 0.62),  # radius, length × R (the long green tube under the head)
    calyx_teeth=5,
    layers=(
        rlayer(6, 0.15, 0.0, 0.62, 1.25, ((0, 1.1), (1, 1.45)), ((0, 0.0), (1, 0.06)), CARNATION_OUTLINE, tip=(0.92, 0.0), bulge=0.05, tuck=0.1),
        rlayer(6, 0.13, 0.1, 0.58, 1.25, ((0, 0.8), (1, 1.15)), ((0, 0.0), (1, 0.06)), CARNATION_OUTLINE, tip=(0.92, 0.0), bulge=0.05, tuck=0.1, phase=0.5),
        rlayer(6, 0.1, 0.2, 0.52, 1.3, ((0, 0.5), (1, 0.8)), ((0, 0.0), (1, 0.05)), CARNATION_OUTLINE, tip=(0.92, 0.0), bulge=0.05, tuck=0.12, phase=1.0),
        rlayer(5, 0.05, 0.3, 0.42, 1.4, ((0, 0.15), (1, 0.42)), ((0, 0.0), (1, 0.04)), CARNATION_OUTLINE, tip=(0.92, 0.0), bulge=0.04, tuck=0.14, phase=0.3),
    ),
    jitter=(0.12, 0.03, 0.07),  # ruffled
    stem_radius=0.65,
    leaves=((-1.75, 0.84), (1.5, 0.92)),
    leaf_width=0.11,
    leaf_tilt=(0.3, 0.7),
)


def build(F, coll, kind="carnation"):
    o = OPTS
    rng = random.Random(o["seed"])
    c, R = head_frame(F)
    S = F["stemLength"]
    axis = tilted_axis(o["tilt"])
    cr, cl = o["calyx"]
    # the calyx tube rises from the head base; the petals open from its rim
    calyx_foot = Vector((0.0, S + 0.02 * R, 0.0))
    rim = calyx_foot + axis * (cl * R)
    pieces = revolved_petals(F, o, rng, rim - axis * (0.08 * R), o["layers"], tilt=o["tilt"])
    k = fit_to_guide(F, [pieces], o["fit_margin"])
    rim = c + (rim - c) * k
    cv, cf = [], []
    kit.tube(cv, cf, [calyx_foot - Vector((0, 0.1 * R, 0)), calyx_foot.lerp(rim, 0.5), rim], [cr * R * 0.8, cr * R, cr * R * 1.05], 5, phase=0.2, cap_top=False)
    calyx = [(cv, cf)]
    side_u, side_v = frame_axes(axis)
    for t in range(o["calyx_teeth"]):
        a = 0.2 + t * TAU / o["calyx_teeth"]
        out = (side_u * math.sin(a) + side_v * math.cos(a)).normalized()
        side = axis.cross(out).normalized()
        b = rim + out * (cr * R)
        tip = b + axis * (0.22 * R) + out * (0.06 * R)
        w = 0.1 * R
        calyx.append(([b - side * w, b + side * w, tip], [(0, 1, 2)]))
    mats = mats_for(kind, COLOURS)
    petals, trees = kit.petals_object(f"{kind}_petals", coll, mats["Petal"], pieces, o["petal_thickness"] * R)
    calyx_obj = shell_object(f"{kind}_calyx", coll, mats["Leaf"], calyx, o["leaf_thickness"] * R)
    parts = {
        "petals": petals,
        "sepals": calyx_obj,
        "stem": stem_and_neck(F, o, coll, mats["Stem"], f"{kind}_stem", calyx_foot, cr * R * 0.8),
        "leaves": leaves(F, o, coll, mats, kind),
    }
    return parts, o, validator(F, o, parts, trees, kind, (0.75, 1.0))
