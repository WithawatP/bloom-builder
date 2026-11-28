"""Lily (M6.5, round 3: docs/design/refs/flowers/lily.png): six long, slender, pointed tepals
that leave a short throat, arch out and curl their tips well down (not a cup or a flat star): three
outer and three inner, alternating but unevenly — each tepal turned, tilted, lengthened and curved
a little differently (seeded, so every build is the same), some held high, some dropping low. A
small upright cluster of thin filaments with little oblong anthers round the pistil; the stem runs
on into the base of the flower without a seam; the face tilted to the front. The head is drawn
1.1 × the shared guide (bouquet-layout.ts HEAD_SCALE). Round 4: the tepal facing the camera stays
level with its neighbours (the lowest one hangs at the back), and a low cup behind the tepal feet
closes the throat, so the bouquet camera sees no open "mouth".

Built by build_flower.py (on flower_kit.py and flower_parts.py); the model contract is in its
docstring.
"""

import math
import random

import bpy

from mathutils.bvhtree import BVHTree
from mathutils.geometry import intersect_ray_tri

import flower_kit as kit
from flower_kit import TAU, PetalFrame, head_frame
from flower_parts import (
    hx,
    opts,
    tilted_axis,
    radial,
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

# A tepal: (r0, h, length, half-width, curl, cup, phase). curl: share of the length → radians from
# the head axis (out of the throat, arching over by two thirds, the last third curled down);
# cup: share → × width (outer: a spoon at the foot, the margins rolled back a little further out;
# inner: a spoon, sitting in the outer ones' notches). Once fit to the guide they are about round
# 2's × 1.3 (outer ~70 mm, inner ~66 mm against 54 and 50).
OUTER = (0.06, 0.0, 1.4, 0.21, ((0, 0.2), (0.3, 0.5), (0.5, 1.0), (0.66, 1.75), (0.8, 2.55), (0.91, 3.1), (1, 3.45)), ((0, -0.4), (0.3, -0.12), (0.55, 0.1), (0.8, 0.06), (1, 0.0)), 0.0)
INNER = (0.045, 0.04, 1.36, 0.24, ((0, 0.1), (0.3, 0.36), (0.5, 0.8), (0.66, 1.5), (0.8, 2.28), (0.91, 2.8), (1, 3.1)), ((0, -0.55), (0.45, -0.3), (0.75, -0.05), (1, 0.0)), math.pi / 3)

OPTS = opts(
    seed=51,
    vary_seed=5,  # the per-tepal variation below (its own stream)
    tilt=0.42,
    throat=-0.5,  # the tepals' bottom point: × R along the tilted axis from the guide centre
    scale=1.109,  # tepals and stamens drawn × this (round 3: × 1.3, then fit × 0.853 to the guide)
    tepals=(OUTER, INNER),
    # outline (left side, [(t, half-width share)]): a narrow foot (neighbours clear near the
    # throat), widest at the middle, tapering to the point before the curl so the tip reads pointed
    # from the front; two fold vertices on the midrib (the second where the tip curls down)
    outline=((0.12, 0.2), (0.3, 0.6), (0.48, 1.0), (0.64, 0.72), (0.78, 0.38), (0.9, 0.14)),
    folds=((0.45, -0.08), (0.8, -0.05)),  # (t, bulge × width): negative = a groove down the midrib
    fold_split=0.66,  # outline points below this share fan round the first fold vertex
    # Per tepal, uniform in ±: azimuth (radians), length (×), lift (radians added to the whole curl:
    # + drops it, − holds it up), curl depth (× the curl past the first third), width (×).
    vary=dict(turn=0.15, length=0.05, lift=0.08, curl=0.05, width=0.07),
    back_lift=0.08,  # radians added to the lift × cos(azimuth): the back held up, the front lower (before the swap)
    clear_step=0.03,  # radians: how far tepals that cut through one another are moved per try
    cross_ok=0.3,  # tepals may cut through one another only this × their length from the throat
    # The throat cup: a faceted tube in Petal just behind the tepal feet (rings at these heights × R
    # up the axis from the throat), so the gaps between the narrow feet show petal, not the stems
    # behind ("an open mouth" from the bouquet camera). Each ring clears every tepal by cup_clear.
    cup_rings=(0.002, 0.06, 0.12),
    cup_bottom=0.05,  # × R below the throat: the point that closes the tube round the stem
    cup_clear=(1.04, 0.02),  # × the farthest tepal point at that height, + × R
    stamens=6,
    stamen_length=0.7,  # × R from the throat: a small cluster, the anthers just out of the throat
    stamen_spread=0.19,  # they stand up, splaying only a little
    filament_radius=0.0145,  # × R: thin
    anther=(0.095, 0.019),  # length, radius × R: small oblong pieces, not bars
    pistil_length=0.74,
    stem_radius=0.75,
    leaves=((-1.75, 1.0), (1.5, 0.9)),
    leaf_width=0.16,
)


def tepal_sheet(frame, o, rng):
    """One faceted tepal: the outline round two fold vertices on the midrib — the lower fans the
    foot and the widest part, the upper the curled point, two triangles bridge them — so the fold
    lines run base → tip and the curl reads as its own facets. Seeded jitter as petal_sheet.
    Returns (verts, faces) wound with the normals out of the flower."""
    jn, jt, js = o["jitter"]

    def pt(t, s, n=0.0):
        n += jn * rng.uniform(-1, 1)
        t = min(1.0, max(0.0, t + jt * rng.uniform(-1, 1)))
        s += js * rng.uniform(-1, 1)
        return frame.point(t, s, n)

    outline = o["outline"]
    left = [pt(t, -w) for t, w in outline]
    right = [pt(t, w) for t, w in outline]
    ring = [frame.point(0.0, 0.0)] + left + [pt(1.0, 0.0)] + right[::-1]
    (t1, b1), (t2, b2) = o["folds"]
    m1, m2 = len(ring), len(ring) + 1
    verts = ring + [pt(t1, 0.0, b1), pt(t2, 0.0, b2)]
    # which fold vertex each ring point fans round: base and lower points → m1, upper and tip → m2
    ts = [0.0] + [t for t, _ in outline] + [1.0] + [t for t, _ in outline][::-1]
    owner = [m1 if t < o["fold_split"] else m2 for t in ts]
    n = len(ring)
    faces = []
    for i in range(n):
        j = (i + 1) % n
        a, b = owner[i], owner[j]
        faces.append((a, i, j))
        if a != b:  # crossing the split: bridge the two fold vertices
            faces.append((a, j, b))
    nrm = (verts[faces[0][1]] - verts[faces[0][0]]).cross(verts[faces[0][2]] - verts[faces[0][0]])
    if nrm.dot(frame.normal(t1)) < 0:
        faces = [f[::-1] for f in faces]
    return verts, faces


def tepals(F, o, axis, throat):
    """Three outer and three inner tepals round `axis` from the throat, each varied a little from
    its layer (o["vary"], seeded by o["vary_seed"]; each tepal's facet jitter has its own seed, so a
    tepal can be redrawn alike), the back ones held up (back_lift), then the front and back tepals
    trade their draws.
    Where two would cut through one another outside the throat, they are moved apart
    `clear_step` at a time (deterministic, so every build is the same). Returns (pieces,
    lengths, azimuths)."""
    R = F["headRadius"] * o["scale"]
    var = random.Random(o["vary_seed"])
    v = o["vary"]
    specs = []
    for r0, h, length, width, curl, cup, phase in o["tepals"]:
        for k in range(3):
            specs.append(dict(
                r0=r0, h=h, curl=curl, cup=cup, length=length, width=width, at=phase + k * TAU / 3,
                turn=v["turn"] * var.uniform(-1, 1),
                fl=1 + v["length"] * var.uniform(-1, 1),
                lift=v["lift"] * var.uniform(-1, 1),
                deep=1 + v["curl"] * var.uniform(-1, 1),
                fw=1 + v["width"] * var.uniform(-1, 1),
            ))
    for sp in specs:  # the back of the head held up and narrower: it clears the small wrap's back wall
        sp["lift"] += o["back_lift"] * math.cos(sp["at"] + sp["turn"])
    # The tepal facing the camera (front) and the one at the back trade everything they drew, so
    # the lowest hangs at the back and the front one stays near its neighbours (no open "mouth").
    front, back = (min(range(len(specs)), key=lambda i: abs((specs[i]["at"] - a + math.pi) % TAU - math.pi)) for a in (0.0, math.pi))
    for key in ("turn", "fl", "lift", "deep", "fw"):
        specs[front][key], specs[back][key] = specs[back][key], specs[front][key]
    for sp in specs:
        sp["phi"], sp["L"], sp["W"] = sp["at"] + sp["turn"], sp["length"] * sp["fl"], sp["width"] * sp["fw"]

    def draw(i):
        sp = specs[i]
        c0 = sp["curl"][1][1]  # past the first third the curl deepens or eases
        table = tuple((t, a + sp["lift"] * min(1.0, t / 0.3) + max(0.0, a - c0) * (sp["deep"] - 1)) for t, a in sp["curl"])
        out = radial(axis, sp["phi"])
        base = throat + axis * (sp["h"] * R) + out * (sp["r0"] * R)
        frame = PetalFrame(base, axis, out, sp["L"] * R, sp["W"] * R, table, sp["cup"], steps=14)
        return tepal_sheet(frame, o, random.Random(o["seed"] * 100 + i))

    pieces = [draw(i) for i in range(len(specs))]
    # Tepals that cut through one another outside the throat are moved apart, a little at a time:
    # an inner one over an outer neighbour is raised; two inner ones are turned apart.
    t0 = kit.to_bl(throat)
    thick = 1.5 * o["petal_thickness"] * R  # thicker: the fit shrinks the tepals, not their shells

    def gap(a, b):
        return abs((specs[a]["phi"] - specs[b]["phi"] + math.pi) % TAU - math.pi)

    pairs = [(j, i) for j in range(3, 6) for i in sorted(range(3), key=lambda i: gap(i, j))[:2]] + [(3, 4), (3, 5), (4, 5)]
    for _ in range(16):
        moved = False
        for a, b in pairs:
            limit = o["cross_ok"] * min(specs[a]["L"], specs[b]["L"]) * R
            if cut_reach(shell(pieces[a], thick), shell(pieces[b], thick), t0) <= limit:
                continue
            moved = True
            if b < 3:  # inner a over outer b
                specs[a]["lift"] -= o["clear_step"]
            else:  # two inner: each turns away from the other
                d = 1.0 if (specs[b]["phi"] - specs[a]["phi"]) % TAU < math.pi else -1.0
                specs[a]["phi"] -= d * o["clear_step"]
                specs[b]["phi"] += d * o["clear_step"]
                pieces[b] = draw(b)
            pieces[a] = draw(a)
        if not moved:
            break
    print("INFO tepals (azimuth°, lift rad, + = lower): " + ", ".join(f"{math.degrees(sp['phi']) % 360:.0f}° {sp['lift']:+.2f}" for sp in sorted(specs, key=lambda sp: sp["phi"] % TAU)))
    return pieces, [sp["L"] * R for sp in specs], [sp["phi"] for sp in specs]


def throat_cup(o, rng, axis, throat, R, pieces, phis):
    """A low faceted tube round the throat just outside the tepal feet, a corner behind each tepal
    (azimuths `phis`): one ring per o["cup_rings"] height, its radius the farthest any tepal
    reaches from the axis at that height (where its triangles cross that plane) × cup_clear — the
    tepals flare faster than a straight line, so between two rings they stay inside — plus a fan
    closing the bottom round the stem. One piece (verts, faces), wound with the normals in (toward
    the tepals), so its shell grows away from them."""

    def reach(h):
        far = 0.0
        for verts, faces in pieces:
            ys = [(p - throat).dot(axis) for p in verts]
            for f in faces:
                for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
                    if (ys[a] - h) * (ys[b] - h) <= 0 and ys[a] != ys[b]:
                        p = verts[a].lerp(verts[b], (h - ys[a]) / (ys[b] - ys[a]))
                        d = p - throat
                        far = max(far, (d - axis * d.dot(axis)).length)
        return far

    k, add = o["cup_clear"]
    phis = sorted(p % TAU for p in phis)
    n = len(phis)
    verts = []
    for h in o["cup_rings"]:
        r = reach(h * R) * k + add * R
        for a in phis:  # a corner right behind each tepal: the rim hides under the feet
            verts.append(throat + axis * (h * R) + radial(axis, a) * (r * (1 + 0.04 * rng.uniform(0, 1))))
    verts.append(throat - axis * (o["cup_bottom"] * R))  # the bottom, under the tepal feet, where the stem comes in
    faces = []
    for j in range(len(o["cup_rings"]) - 1):
        for i in range(n):
            a, b = j * n + i, j * n + (i + 1) % n
            faces += [(a, b, b + n), (a, b + n, a + n)]
    bottom = len(verts) - 1
    faces += [(bottom, (i + 1) % n, i) for i in range(n)]
    f = faces[0]
    nrm = (verts[f[1]] - verts[f[0]]).cross(verts[f[2]] - verts[f[0]])
    if nrm.dot(verts[f[0]] - (throat + axis * axis.dot(verts[f[0]] - throat))) > 0:
        faces = [g[::-1] for g in faces]
    return verts, faces


def shell(piece, thickness):
    """The tepal as the closed thin shell it becomes (kit.solidify): (vertices, polygons) in
    Blender space."""
    ob = kit.mesh_object("_lily_probe", bpy.context.scene.collection, piece[0], piece[1], None)
    kit.solidify(ob, thickness)
    me = ob.data
    out = [v.co.copy() for v in me.vertices], [tuple(p.vertices) for p in me.polygons]
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return out


def cut_reach(sa, sb, t0):
    """How far from the throat (Blender point t0) two shells cut through one another (0 if they
    do not)."""
    (ca, fa), (cb, fb) = sa, sb
    hits = BVHTree.FromPolygons(ca, fa).overlap(BVHTree.FromPolygons(cb, fb))
    d = [(p - t0).length for i, j in hits for ta in tris_of(ca, fa[i]) for tb in tris_of(cb, fb[j]) for p in cut_points(ta, tb)]
    return max(d, default=0.0)


def tris_of(co, poly):
    return [[co[poly[0]], co[poly[k]], co[poly[k + 1]]] for k in range(1, len(poly) - 1)]


def cut_points(ta, tb):
    """Where triangle ta's edges pass through triangle tb, and the other way round."""
    pts = []
    for a, b in ((ta, tb), (tb, ta)):
        for i in range(3):
            p, q = a[i], a[(i + 1) % 3]
            d = q - p
            hit = intersect_ray_tri(b[0], b[1], b[2], d, p, True)
            if hit is not None and (hit - p).length <= d.length:
                pts.append(hit)
    return pts


def build(F, coll, kind="lily"):
    o = OPTS
    rng = random.Random(o["seed"])
    c, R0 = head_frame(F)
    R = R0 * o.get("scale", 1.0)  # drawn × scale, then fit to the guide if it would leave it
    axis = tilted_axis(o["tilt"])
    throat = c + axis * (o["throat"] * R)
    pieces, spans, phis = tepals(F, o, axis, throat)
    cup = throat_cup(o, rng, axis, throat, R, pieces, phis)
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
    k = fit_to_guide(F, [pieces, [cup], filaments, anthers, [(pv, pf)], [stigma]], o["fit_margin"])
    throat = c + (throat - c) * k
    print(f"INFO drawn × {o['scale']}, fit × {k:.3f}: tepals {min(spans) * k * 1000:.1f}–{max(spans) * k * 1000:.1f} mm long, stamens {o['stamen_length'] * R * k * 1000:.1f} mm")
    mats = mats_for(kind, COLOURS)
    thickness = o["petal_thickness"] * R
    shells = [shell(p, thickness) for p in pieces]
    cup_shell = shell(cup, thickness)
    petals, trees = kit.petals_object(f"{kind}_petals", coll, mats["Petal"], pieces + [cup], thickness)
    # the stem runs on into the base of the flower at its own width: no lighter neck, no seam
    sr = o["stem_radius"] * F["stemRadius"]
    stem = stem_and_neck(F, o, coll, mats["Stem"], f"{kind}_stem", throat + axis * (0.04 * R0), sr * 0.95, extra=filaments + [(pv, pf), stigma], neck=0.2)
    parts = {
        "petals": petals,
        "center": solid_object(f"{kind}_center", coll, mats["Center"], anthers),
        "stem": stem,
        "leaves": leaves(F, o, coll, mats, kind),
    }
    common = validator(F, o, parts, trees, kind, (0.8, 1.0), head_keys=("petals", "center"))
    limit = o["cross_ok"] * min(spans) * k

    def run():
        # the shared check counts touching pairs (INFO); here a cut must stay inside the throat
        t0 = kit.to_bl(throat)
        far = max(cut_reach(shells[a], shells[b], t0) for a in range(6) for b in range(a + 1, 6))
        ok = far <= limit
        print(f"{'PASS' if ok else 'FAIL'} tepals cut through one another only inside the throat (at most {far * 1000:.1f} mm from it, <= {limit * 1000:.1f})")
        cut = max(cut_reach(cup_shell, sh, t0) for sh in shells)
        print(f"{'PASS' if cut == 0 else 'FAIL'} the throat cup clear of every tepal (cut {cut * 1000:.1f} mm from the throat)")
        return common() and ok and cut == 0

    return parts, o, run
