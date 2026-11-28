"""Lily (M6.5, round 2: docs/design/refs/flowers/lily.png): six long, slender, pointed tepals
that leave a short throat, bend out and curl their tips down (not a cup), a small upright cluster of
thin filaments with little oblong anthers round the pistil, the stem running on into the base of
the flower without a seam; the face tilted to the front.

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
        # (count, r0, h, length, half-width, curl: out from the throat, flat by two thirds, the tip
        # curled down; cup: a gentle spoon; outline: narrow foot, widest low, a long point)
        layer(3, 0.06, 0.0, 1.1, 0.22, ((0, 0.18), (0.35, 0.62), (0.7, 1.5), (0.88, 2.0), (1, 2.65)), ((0, -0.45), (0.5, -0.2), (1, 0.0)), ((0.12, 0.3), (0.38, 1.0), (0.66, 0.66), (0.86, 0.3)), bulge=-0.09, tuck=0.0),
        layer(3, 0.05, 0.03, 1.02, 0.25, ((0, 0.15), (0.35, 0.58), (0.7, 1.42), (0.88, 1.9), (1, 2.55)), ((0, -0.5), (0.5, -0.24), (1, 0.0)), ((0.12, 0.3), (0.38, 1.0), (0.66, 0.66), (0.86, 0.3)), bulge=-0.09, tuck=0.0, phase=math.pi / 3),
    ),
    stamens=6,
    stamen_length=0.62,  # × R from the throat: a small cluster, well inside the tepals
    stamen_spread=0.16,  # they stand up, splaying only a little
    filament_radius=0.014,  # × R: thin
    anther=(0.09, 0.018),  # length, radius × R: small oblong pieces, not bars
    pistil_length=0.66,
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
        fr = o["filament_radius"] * R
        kit.tube(tv, tf, pts, [fr * 1.3, fr, fr * 0.85], 3, phase=phi)
        filaments.append((tv, tf))
        side = axis.cross(out).normalized()
        al, ar = o["anther"]
        tip = pts[-1]
        # an oblong anther balanced across the filament's tip, tipped a little up (a T, as lilies)
        d = (side + axis * 0.35).normalized()
        av, af = [], []
        kit.tube(av, af, [tip - d * (al * R / 2), tip, tip + d * (al * R / 2)], [ar * R * 0.5, ar * R, ar * R * 0.5], 4, phase=0.4)
        anthers.append((av, af))
    pv, pf = [], []
    Lp = o["pistil_length"] * R
    fr = o["filament_radius"] * R
    kit.tube(pv, pf, [throat + axis * (0.05 * R), throat + axis * (0.55 * Lp), throat + axis * Lp], [fr * 1.6, fr * 1.3, fr * 1.2], 3)
    stigma = blob(throat + axis * (Lp + 0.02 * R), (0.04 * R, 0.03 * R), axis, rng, rings=((0.0, 3),), jitter=0.05)
    k = fit_to_guide(F, [pieces, filaments, anthers, [(pv, pf)], [stigma]], o["fit_margin"])
    throat = c + (throat - c) * k
    mats = mats_for(kind, COLOURS)
    petals, trees = kit.petals_object(f"{kind}_petals", coll, mats["Petal"], pieces, o["petal_thickness"] * R)
    # the stem runs on into the base of the flower at its own width: no lighter neck, no seam
    sr = o["stem_radius"] * F["stemRadius"]
    stem = stem_and_neck(F, o, coll, mats["Stem"], f"{kind}_stem", throat + axis * (0.04 * R0), sr * 0.95, extra=filaments + [(pv, pf), stigma], neck=0.2)
    parts = {
        "petals": petals,
        "center": solid_object(f"{kind}_center", coll, mats["Center"], anthers),
        "stem": stem,
        "leaves": leaves(F, o, coll, mats, kind),
    }
    return parts, o, validator(F, o, parts, trees, kind, (0.8, 1.0), head_keys=("petals", "center"), overlap_hard=False)
