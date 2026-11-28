"""Daisy (M6.5): narrow white rays round a domed yellow centre, the face tilted to the front.

Built by build_flower.py (on flower_kit.py and flower_parts.py); the model contract is in its
docstring.
"""

import random

import flower_kit as kit
from flower_kit import head_frame
from flower_parts import (
    hx,
    opts,
    layer,
    RAY_OUTLINE,
    tilted_axis,
    fit_to_guide,
    solid_object,
    stem_and_neck,
    blob,
    mats_for,
    leaves,
    validator,
    rays,
)

# Petal's colour only matters in Blender (the web recolours it from flower.colorHex); Center is
# fixed and exported.
COLOURS = {"Petal": hx("#fffaf0"), "Center": hx("#dcb24f")}  # seedPalette.flowers.daisy, daisyCenter

OPTS = opts(
    seed=31,
    tilt=0.62,  # the face turns this far (radians) from straight up toward the front
    disc_at=0.1,  # the face's centre: × R up the tilted axis from the guide centre
    rays=18,
    ray=layer(18, 0.3, 0.0, 0.66, 0.11, ((0, 1.42), (1, 1.62)), ((0, -0.35), (1, -0.15)), RAY_OUTLINE, bulge=0.05, tuck=0.0),
    ray_drop=0.05,  # every other ray sits this × R lower (so neighbours never cut through)
    centre_radii=(0.31, 0.16),  # yellow dome: across, along the axis (× R)
    calyx_radii=(0.26, 0.12),
    stem_radius=0.65,
    leaves=((-1.75, 0.95), (1.5, 0.85)),
    leaf_width=0.14,
)


def build(F, coll, kind="daisy"):
    o = OPTS
    rng = random.Random(o["seed"])
    c, R = head_frame(F)
    axis = tilted_axis(o["tilt"])
    disc = c + axis * (o["disc_at"] * R)
    pieces = rays(F, o, rng, axis, disc, [o["ray"]])
    cr = o["centre_radii"]
    centre = [blob(disc + axis * (0.02 * R), (cr[0] * R, cr[1] * R), axis, rng, rings=((0.55, 5), (0.0, 8)), jitter=0.1, bottom=False)]
    cal = o["calyx_radii"]
    calyx = [blob(disc - axis * (0.1 * R), (cal[0] * R, cal[1] * R), axis, rng, rings=((0.2, 6),), jitter=0.1)]
    k = fit_to_guide(F, [pieces, centre, calyx], o["fit_margin"])
    disc = c + (disc - c) * k
    mats = mats_for(kind, COLOURS)
    petals, trees = kit.petals_object(f"{kind}_petals", coll, mats["Petal"], pieces, o["petal_thickness"] * R)
    attach = disc - axis * (0.14 * R * k)
    parts = {
        "petals": petals,
        "center": solid_object(f"{kind}_center", coll, mats["Center"], centre),
        "sepals": solid_object(f"{kind}_calyx", coll, mats["Leaf"], calyx),
        "stem": stem_and_neck(F, o, coll, mats["Stem"], f"{kind}_stem", attach, 0.12 * R),
        "leaves": leaves(F, o, coll, mats, kind),
    }
    return parts, o, validator(F, o, parts, trees, kind, (0.7, 1.0), head_keys=("petals", "center"))
