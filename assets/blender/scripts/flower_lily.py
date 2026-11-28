"""Lily (M6.5): six pointed tepals, a trumpet that curls back, long stamens with dark anthers
round a pistil; the face tilted to the front.

Built by build_flower.py (on flower_kit.py and flower_parts.py); the model contract is in its
docstring.
"""

import math
import random

import flower_kit as kit
from flower_kit import TAU, head_frame
from flower_parts import (
    hx,
    opts,
    layer,
    tilted_axis,
    radial,
    petal_layers,
    fit_to_guide,
    solid_object,
    stem_and_neck,
    blob,
    mats_for,
    leaves,
    validator,
)

# Petal's colour only matters in Blender (the web recolours it from flower.colorHex); Center is
# fixed and exported.
COLOURS = {"Petal": hx("#f6efe4"), "Center": hx("#8a4527")}  # seedPalette.flowers.lily, lilyAnther

OPTS = opts(
    seed=51,
    tilt=0.42,
    throat=-0.5,  # the tepals' bottom point: × R along the tilted axis from the guide centre
    scale=1.3,  # tepals and stamens drawn × this (then fit to the guide)
    tepals=(
        layer(3, 0.06, 0.0, 1.02, 0.28, ((0, 0.22), (0.4, 0.5), (0.72, 1.25), (1, 1.95)), ((0, -0.55), (0.5, -0.25), (1, 0.15)), ((0.16, 0.5), (0.45, 1.0), (0.74, 0.72), (0.9, 0.36)), bulge=-0.08, tuck=0.0),
        layer(3, 0.05, 0.03, 0.96, 0.32, ((0, 0.2), (0.4, 0.46), (0.72, 1.18), (1, 1.85)), ((0, -0.6), (0.5, -0.3), (1, 0.1)), ((0.16, 0.5), (0.45, 1.0), (0.74, 0.72), (0.9, 0.36)), bulge=-0.08, tuck=0.0, phase=math.pi / 3),
    ),
    stamens=6,
    stamen_length=0.92,  # × R from the throat
    stamen_spread=0.4,
    anther=(0.17, 0.05),  # length, radius × R
    pistil_length=1.02,
    stem_radius=0.75,
    leaves=((-1.75, 1.0), (1.5, 0.9)),
    leaf_width=0.16,
)


def build(F, coll, kind="lily"):
    o = OPTS
    rng = random.Random(o["seed"])
    c, R0 = head_frame(F)
    R = R0 * o.get("scale", 1.0)  # drawn larger, then fit to the guide
    axis = tilted_axis(o["tilt"])
    throat = c + axis * (o["throat"] * R)
    pieces = petal_layers(F, o, rng, axis, throat, o["tepals"])
    # stamens: filaments curving up and out, a dark anther across each tip; the pistil in the middle
    filaments, anthers = [], []
    for k in range(o["stamens"]):
        phi = k * TAU / o["stamens"] + math.pi / 6 + 0.1 * rng.uniform(-1, 1)
        out = radial(axis, phi)
        Ls = o["stamen_length"] * R * (1 + 0.06 * rng.uniform(-1, 1))
        pts = [throat + axis * (0.08 * R), throat + axis * (0.5 * Ls) + out * (0.25 * o["stamen_spread"] * Ls), throat + axis * Ls + out * (o["stamen_spread"] * Ls)]
        tv, tf = [], []
        kit.tube(tv, tf, pts, [0.03 * R, 0.025 * R, 0.02 * R], 3, phase=phi)
        filaments.append((tv, tf))
        side = axis.cross(out).normalized()
        al, ar = o["anther"]
        tip = pts[-1]
        av, af = [], []
        kit.tube(av, af, [tip - side * (al * R / 2), tip + side * (al * R / 2)], [ar * R, ar * R], 4, phase=0.4)
        anthers.append((av, af))
    pv, pf = [], []
    Lp = o["pistil_length"] * R
    kit.tube(pv, pf, [throat + axis * (0.05 * R), throat + axis * (0.55 * Lp), throat + axis * Lp], [0.04 * R, 0.035 * R, 0.03 * R], 3)
    stigma = blob(throat + axis * (Lp + 0.03 * R), (0.07 * R, 0.05 * R), axis, rng, rings=((0.0, 3),), jitter=0.05)
    k = fit_to_guide(F, [pieces, filaments, anthers, [(pv, pf)], [stigma]], o["fit_margin"])
    throat = c + (throat - c) * k
    mats = mats_for(kind, COLOURS)
    petals, trees = kit.petals_object(f"{kind}_petals", coll, mats["Petal"], pieces, o["petal_thickness"] * R)
    stem = stem_and_neck(F, o, coll, mats["Stem"], f"{kind}_stem", throat - axis * (0.05 * R), 0.09 * R, extra=filaments + [(pv, pf), stigma])
    parts = {
        "petals": petals,
        "center": solid_object(f"{kind}_center", coll, mats["Center"], anthers),
        "stem": stem,
        "leaves": leaves(F, o, coll, mats, kind),
    }
    return parts, o, validator(F, o, parts, trees, kind, (0.8, 1.0), head_keys=("petals", "center"), overlap_hard=False)
