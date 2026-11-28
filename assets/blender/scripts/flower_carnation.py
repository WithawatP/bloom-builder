"""Carnation (M6.5): a dense ruffled pom of big-toothed petals inside a ring of large guard petals
spread almost flat, on a short stout calyx with teeth.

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
    floor_cone,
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

# M6.5 round 2 (docs/design/refs/flowers/carnation.png): fewer, bigger petals in two groups — a
# dense ruffled pom in the middle and a ring of big single guard petals spread almost flat round
# it. The top edge has a few big teeth (low-poly), not a fine frill: up the left side to the outer
# corner, a notch, one tooth, then the tip notch in the middle (tip below 1); mirrored on the right.
CARNATION_OUTLINE = ((0.32, 0.55), (0.8, 1.0), (0.8, 0.62), (1.0, 0.42))
GUARD_OUTLINE = ((0.12, 0.6), (0.74, 1.0), (0.82, 0.66), (1.0, 0.46))  # wide from low down

OPTS = opts(
    seed=71,
    tilt=0.12,
    calyx=(0.29, 0.34),  # radius, length × R: short and stout, so the head reads ~3× its width
    calyx_at=0.5,  # the calyx starts this × R over the head base (the stem runs on up to it), so the
    # guard petals open near the widest of the head guide
    calyx_teeth=5,
    calyx_tooth=0.07,  # × R
    layers=(
        # guard petals: big, few, spread out nearly flat (tips just over horizontal), cupped a
        # little so they still show from the front
        rlayer(5, 0.2, 0.02, 0.9, 1.35, ((0, 0.95), (0.45, 1.36), (1, 1.66)), ((0, 0.0), (0.5, -0.04), (1, 0.06)), GUARD_OUTLINE, tip=(0.9, 0.0), bulge=0.06, tuck=0.08),
        # the pom: three layers of shorter ruffled petals packed tight, each in more upright,
        # edges rolled out
        rlayer(7, 0.14, 0.1, 0.68, 1.6, ((0, 0.5), (1, 1.02)), ((0, 0.0), (1, 0.1)), CARNATION_OUTLINE, tip=(0.88, 0.0), bulge=0.06, tuck=0.1, phase=0.45),
        rlayer(7, 0.09, 0.2, 0.58, 1.7, ((0, 0.26), (1, 0.74)), ((0, 0.0), (1, 0.1)), CARNATION_OUTLINE, tip=(0.88, 0.0), bulge=0.05, tuck=0.12, phase=0.9),
        rlayer(5, 0.03, 0.3, 0.46, 1.9, ((0, 0.04), (1, 0.42)), ((0, 0.0), (1, 0.12)), CARNATION_OUTLINE, tip=(0.88, 0.0), bulge=0.04, tuck=0.14, phase=0.3),
    ),
    jitter=(0.07, 0.03, 0.06),  # ruffled
    floor=(0.36, 0.12),  # flower_parts.floor_cone under the pom (radius, rise × R): no green shows through
    fit_margin=0.985,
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
    calyx_foot = Vector((0.0, S + o["calyx_at"] * R, 0.0))
    rim = calyx_foot + axis * (cl * R)
    bottom = rim - axis * (0.08 * R)
    pieces = revolved_petals(F, o, rng, bottom, o["layers"], tilt=o["tilt"])
    fr, fh = o["floor"]
    pieces.append(floor_cone(bottom, axis, fr * R, fh * R, rng))
    k = fit_to_guide(F, [pieces], o["fit_margin"])
    rim = c + (rim - c) * k
    cv, cf = [], []
    top = rim - axis * (0.11 * R)  # just under the petals' bottom, so no rim shows through them
    kit.tube(cv, cf, [calyx_foot - Vector((0, 0.1 * R, 0)), calyx_foot.lerp(top, 0.5), top], [cr * R * 0.55, cr * R * 0.95, cr * R], 6, phase=0.2, cap_top=False)
    calyx = [(cv, cf)]
    side_u, side_v = frame_axes(axis)
    for t in range(o["calyx_teeth"]):
        a = 0.2 + t * TAU / o["calyx_teeth"]
        out = (side_u * math.sin(a) + side_v * math.cos(a)).normalized()
        side = axis.cross(out).normalized()
        b = top - axis * (0.04 * R) + out * (cr * R)
        tip = b + axis * (o["calyx_tooth"] * R) + out * (0.02 * R)
        w = 0.1 * R
        calyx.append(([b - side * w, b + side * w, tip], [(0, 1, 2)]))
    mats = mats_for(kind, COLOURS)
    petals, trees = kit.petals_object(f"{kind}_petals", coll, mats["Petal"], pieces, o["petal_thickness"] * R)
    calyx_obj = shell_object(f"{kind}_calyx", coll, mats["Leaf"], calyx, o["leaf_thickness"] * R)
    head_w = 2 * max(math.hypot(p.x, p.z) for p in kit.layout_points(petals))
    calyx_w = 2 * max(math.hypot(p.x, p.z) for p in kit.layout_points(calyx_obj))
    print(f"INFO head {head_w / calyx_w:.2f} × as wide as the calyx (the brief: 2.5–3)")
    parts = {
        "petals": petals,
        "sepals": calyx_obj,
        "stem": stem_and_neck(F, o, coll, mats["Stem"], f"{kind}_stem", calyx_foot - Vector((0, 0.1 * R, 0)), cr * R * 0.55),
        "leaves": leaves(F, o, coll, mats, kind),
    }
    return parts, o, validator(F, o, parts, trees, kind, (0.9, 1.0))
