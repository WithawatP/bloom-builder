"""Baby's breath (M6.5): a branching spray of tiny white flowers.

Built by build_flower.py (on flower_kit.py and flower_parts.py); the model contract is in its
docstring.
"""

import math
import random

from mathutils import Quaternion, Vector

import flower_kit as kit
from flower_kit import TAU, head_frame
from flower_parts import (
    hx,
    opts,
    radial,
    fit_to_guide,
    solid_object,
    stem_and_neck,
    mats_for,
    leaves,
    validator,
)

# Petal's colour only matters in Blender (the web recolours it from flower.colorHex); Center is
# fixed and exported.
COLOURS = {"Petal": hx("#f8f5ee")}  # seedPalette.flowers.gypsophila

OPTS = opts(
    seed=81,
    trunk=0.2,  # the stem goes on this × R over the head base before it branches
    branches=5,
    branch_length=(0.82, 0.5),  # primary, twig (× R)
    twigs=3,
    flowers_per_twig=4,
    flower_radius=(0.065, 0.085),  # × R (seeded between)
    branch_radius=(0.045, 0.028),  # × R
    stem_radius=0.6,
    leaves=((-1.75, 0.7), (1.5, 0.62)),
    leaf_width=0.12,
    leaf_tilt=(0.35, 0.7),
)


def tiny_flower(centre, r, rng):
    """A tiny faceted flower: a jittered octahedron (8 triangles)."""
    pts = [Vector((1, 0, 0)), Vector((-1, 0, 0)), Vector((0, 1, 0)), Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((0, 0, -1))]
    turn = Quaternion((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)), rng.uniform(0, TAU))
    verts = [centre + (turn @ p) * (r * (1 + 0.25 * rng.uniform(-1, 1))) for p in pts]
    faces = [(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)]
    return verts, faces


def build(F, coll, kind="gypsophila"):
    o = OPTS
    rng = random.Random(o["seed"])
    c, R = head_frame(F)
    S = F["stemLength"]
    axis = Vector((0.0, 1.0, 0.0))
    fork = Vector((0.0, S + o["trunk"] * R, 0.0))
    b0, b1 = o["branch_radius"]
    L1, L2 = o["branch_length"]
    branches, flowers = [], []
    f_lo, f_hi = o["flower_radius"]

    def cluster(at, count, spread):
        for _ in range(count):
            off = Vector((rng.uniform(-1, 1), rng.uniform(-0.4, 1), rng.uniform(-1, 1))).normalized() * (spread * rng.uniform(0.4, 1.0))
            flowers.append(tiny_flower(at + off, rng.uniform(f_lo, f_hi) * R, rng))

    cluster(fork + axis * (0.55 * R), o["flowers_per_twig"], 0.14 * R)
    for i in range(o["branches"]):
        phi = i * TAU / o["branches"] + 0.3 * rng.uniform(-1, 1)
        lean = 0.55 + 0.25 * rng.uniform(-1, 1)
        d = (axis * math.cos(lean) + radial(axis, phi) * math.sin(lean)).normalized()
        end = fork + d * (L1 * R * (1 + 0.15 * rng.uniform(-1, 1)))
        tv, tf = [], []
        kit.tube(tv, tf, [fork, end], [b0 * R, b1 * R], 3, phase=phi)
        branches.append((tv, tf))
        for j in range(o["twigs"]):
            tphi = phi + (j - 1) * 0.9 + 0.2 * rng.uniform(-1, 1)
            tlean = lean + 0.25 + 0.2 * rng.uniform(-1, 1)
            td = (axis * math.cos(tlean) + radial(axis, tphi) * math.sin(tlean)).normalized()
            if j == 1:
                td = (td + axis * 0.8).normalized()
            tend = end + td * (L2 * R * (1 + 0.2 * rng.uniform(-1, 1)))
            tv, tf = [], []
            kit.tube(tv, tf, [end, tend], [b1 * R, b1 * R * 0.6], 3, phase=tphi)
            branches.append((tv, tf))
            cluster(tend, o["flowers_per_twig"], 0.12 * R)
    k = fit_to_guide(F, [flowers, branches], o["fit_margin"])
    mats = mats_for(kind, COLOURS)
    petals = solid_object(f"{kind}_petals", coll, mats["Petal"], flowers)
    fork_k = c + (fork - c) * k
    stem = stem_and_neck(F, o, coll, mats["Stem"], f"{kind}_stem", fork_k, b0 * R, extra=branches)
    parts = {"petals": petals, "stem": stem, "leaves": leaves(F, o, coll, mats, kind)}
    return parts, o, validator(F, o, parts, [], kind, (0.75, 1.0))
