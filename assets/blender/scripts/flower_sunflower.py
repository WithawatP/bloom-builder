"""Sunflower (M6.5): two rows of yellow rays round a big brown disc, green bracts behind, the
face tilted to the front.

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
    RAY_OUTLINE,
    tilted_axis,
    radial,
    fit_to_guide,
    solid_object,
    shell_object,
    stem_and_neck,
    blob,
    mats_for,
    leaves,
    validator,
    rays,
)

# Petal's colour only matters in Blender (the web recolours it from flower.colorHex); Center is
# fixed and exported.
COLOURS = {"Petal": hx("#f0c460"), "Center": hx("#6b4a2e")}  # seedPalette.flowers.sunflower, sunflowerCenter

OPTS = opts(
    seed=61,
    tilt=0.7,
    disc_at=0.12,
    rows=(
        layer(14, 0.44, 0.0, 0.54, 0.14, ((0, 1.46), (1, 1.6)), ((0, -0.3), (1, -0.1)), RAY_OUTLINE, bulge=0.05, tuck=0.0),
        layer(14, 0.4, -0.05, 0.56, 0.15, ((0, 1.62), (1, 1.82)), ((0, -0.3), (1, -0.1)), RAY_OUTLINE, bulge=0.05, tuck=0.0, phase=math.pi / 14),
    ),
    disc_radii=(0.47, 0.13),
    bracts=11,
    bract=(0.36, 0.62),  # inner and outer radius × R
    stem_radius=0.95,
    leaves=((-1.75, 0.68), (1.5, 0.68)),
    leaf_width=0.48,
    leaf_outline=((0.3, 1.0), (0.66, 0.72)),
    leaf_tilt=(0.45, 0.9),
)


def build(F, coll, kind="sunflower"):
    o = OPTS
    rng = random.Random(o["seed"])
    c, R = head_frame(F)
    axis = tilted_axis(o["tilt"])
    disc = c + axis * (o["disc_at"] * R)
    pieces = rays(F, o, rng, axis, disc, o["rows"])
    dr = o["disc_radii"]
    centre = [blob(disc + axis * (0.015 * R), (dr[0] * R, dr[1] * R), axis, rng, rings=((0.6, 6), (0.28, 9), (0.0, 11)), jitter=0.08, bottom=False)]
    r_in, r_out = o["bract"]
    bracts = []
    for k in range(o["bracts"]):
        phi = (k + 0.5) * TAU / o["bracts"] + 0.1 * rng.uniform(-1, 1)
        out = radial(axis, phi)
        side = axis.cross(out).normalized()
        b = disc - axis * (0.12 * R) + out * (r_in * R)
        tip = disc - axis * (0.2 * R) + out * (r_out * R * (1 + 0.08 * rng.uniform(-1, 1)))
        w = 0.1 * R
        mid = b.lerp(tip, 0.4) - axis * (0.03 * R)
        verts = [b - side * w, b + side * w, tip, mid]
        faces = [(3, 1, 0), (3, 2, 1), (3, 0, 2)][:2] + [(0, 3, 2)]
        bracts.append((verts, faces))
    back = [blob(disc - axis * (0.12 * R), (0.4 * R, 0.1 * R), axis, rng, rings=((0.2, 7),), jitter=0.08)]
    k = fit_to_guide(F, [pieces, centre, bracts, back], o["fit_margin"])
    disc = c + (disc - c) * k
    mats = mats_for(kind, COLOURS)
    petals, trees = kit.petals_object(f"{kind}_petals", coll, mats["Petal"], pieces, o["petal_thickness"] * R)
    bract_obj = shell_object(f"{kind}_bracts", coll, mats["Leaf"], bracts, o["leaf_thickness"] * R)
    back_obj = solid_object(f"{kind}_back", coll, mats["Leaf"], back)
    sepals = kit.join_objects([bract_obj, back_obj], f"{kind}_sepals")
    kit.finish(sepals)
    attach = disc - axis * (0.2 * R * k)
    parts = {
        "petals": petals,
        "center": solid_object(f"{kind}_center", coll, mats["Center"], centre),
        "sepals": sepals,
        "stem": stem_and_neck(F, o, coll, mats["Stem"], f"{kind}_stem", attach, 0.2 * R),
        "leaves": leaves(F, o, coll, mats, kind),
    }
    return parts, o, validator(F, o, parts, trees, kind, (0.85, 1.0), head_keys=("petals", "center"))
