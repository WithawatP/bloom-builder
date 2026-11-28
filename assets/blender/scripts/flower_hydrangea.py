"""Hydrangea (M6.5): a round dome of small four-petal florets over a faceted core.

Built by build_flower.py (on flower_kit.py and flower_parts.py); the model contract is in its
docstring.
"""

import math
import random

from mathutils import Vector

from flower_kit import TAU, frame_axes, head_frame
from flower_parts import (
    hx,
    opts,
    fit_to_guide,
    solid_object,
    stem_and_neck,
    blob,
    mats_for,
    leaves,
    validator,
    head_bottom_y,
)

# Petal's colour only matters in Blender (the web recolours it from flower.colorHex); Center is
# fixed and exported.
COLOURS = {"Petal": hx("#b9c3d6")}  # seedPalette.flowers.hydrangea

OPTS = opts(
    seed=41,
    core_radius=0.7,  # the mass under the florets, × R
    core_drop=0.08,
    florets=34,
    floret_cap=2.05,  # florets cover the ball down to this polar angle (radians) from the top
    floret_size=0.25,  # petal tip radius × R
    floret_lift=0.8,  # florets sit this × R from the core's centre
    leaves=((-1.75, 0.72), (1.5, 0.72)),
    leaf_width=0.42,
    leaf_outline=((0.36, 1.0), (0.72, 0.66)),
    leaf_tilt=(0.42, 0.85),
    stem_radius=0.8,
)


def floret(centre, normal, size, rng, phase):
    """A four-petal floret as one closed faceted star: a raised centre, 4 petal tips and 4 notches
    round it, a point underneath (16 triangles)."""
    u, v = frame_axes(normal)
    verts = [centre + normal * (0.22 * size)]
    for k in range(8):
        a = phase + k * TAU / 8
        tip = k % 2 == 0
        r = size * (1.0 + 0.12 * rng.uniform(-1, 1)) if tip else size * 0.62
        lift = (0.12 if tip else 0.1) * size
        verts.append(centre + (u * math.cos(a) + v * math.sin(a)) * r + normal * lift)
    verts.append(centre - normal * (0.45 * size))
    faces = []
    for k in range(8):
        a, b = 1 + k, 1 + (k + 1) % 8
        faces.append((0, a, b))
        faces.append((9, b, a))
    n0 = (verts[1] - verts[0]).cross(verts[2] - verts[0])
    if n0.dot(normal) < 0:
        faces = [f[::-1] for f in faces]
    return verts, faces


def build(F, coll, kind="hydrangea"):
    o = OPTS
    rng = random.Random(o["seed"])
    c, R = head_frame(F)
    axis = Vector((0.0, 1.0, 0.0))
    centre = c - axis * (o["core_drop"] * R)
    core = [blob(centre, (o["core_radius"] * R, o["core_radius"] * R * 0.92), axis, rng, rings=((0.6, 6), (0.1, 8), (-0.5, 6)), jitter=0.08)]
    florets = []
    n = o["florets"]
    golden = math.pi * (3 - math.sqrt(5))
    cap = 1 - math.cos(o["floret_cap"])
    for i in range(n):
        z = 1 - cap * (i + 0.5) / n  # cos(polar angle): from the top down to the cap
        r = math.sqrt(max(0.0, 1 - z * z))
        a = i * golden
        nrm = Vector((math.sin(a) * r, z, math.cos(a) * r))
        nrm = (nrm + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * 0.06).normalized()
        size = o["floret_size"] * R * (1 + 0.15 * rng.uniform(-1, 1))
        florets.append(floret(centre + nrm * (o["floret_lift"] * R), nrm, size, rng, rng.uniform(0, TAU)))
    fit_to_guide(F, [core, florets], o["fit_margin"])
    y0 = min(head_bottom_y(core), head_bottom_y(florets))
    mats = mats_for(kind, COLOURS)
    petals = solid_object(f"{kind}_petals", coll, mats["Petal"], core + florets)
    stem = stem_and_neck(F, o, coll, mats["Stem"], f"{kind}_stem", Vector((0.0, y0 + 0.1 * R, 0.0)), 0.16 * R)
    parts = {"petals": petals, "stem": stem, "leaves": leaves(F, o, coll, mats, kind)}
    return parts, o, validator(F, o, parts, [], kind, (0.85, 1.0))
