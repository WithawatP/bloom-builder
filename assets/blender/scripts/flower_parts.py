"""Shared shape pieces for the M6.5 flowers (flower_<kind>.py): option defaults, petal layers (flat
and wrapped), fitting a head into the guide sphere, stems with a neck, sepals, blobs, rays, and the
per-flower checks. Lower-level helpers live in flower_kit.py.

Each head is drawn in "design units" (× headRadius) round the guide's centre, then fit_to_guide()
shrinks it toward that centre if any vertex would leave the sphere — so the shapes stay readable
choices in each flower's file and the contract (docs/SPEC.md §7) holds for any layout.
"""

import math

from mathutils import Quaternion, Vector

import flower_kit as kit
from flower_kit import TAU, PetalFrame, frame_axes, head_frame, petal_sheet


def hx(h):
    return kit.hex_srgb(h)


# Stem and leaf defaults: the tulip's (build_flower.py OPTS), shared unless a flower overrides.
BASE = {
    "tri_budget": 3000,  # per flower (models:check: 3,000 triangles, 80 KB)
    "petal_thickness": 0.012,  # × headRadius
    "jitter": (0.05, 0.03, 0.05),  # petal vertices: normal, along, across × width (seeded)
    "fit_margin": 0.975,  # the head fills at most this share of the guide sphere's radius
    "stem_sides": 5,
    "stem_radius": 0.7,  # × stemRadius
    "kink_at": 0.45,
    "kink": 0.6,
    "receptacle_below": 0.1,
    "leaves": ((-1.75, 1.05), (1.5, 0.92)),
    "leaf_width": 0.18,
    "leaf_outline": ((0.3, 1.0), (0.65, 0.72)),
    "leaf_jitter": (0.03, 0.12),
    "leaf_tilt": (0.25, 0.6),
    "leaf_fold": 0.35,
    "leaf_twist": 1.0,
    "leaf_tip_max": 1 / 3,
    "leaf_reach_max": 1.3,
    "leaf_thickness": 0.01,
    "leaf_clear": 0.1,
}


def opts(**kw):
    d = dict(BASE)
    d.update(kw)
    return d


# A petal layer: count, base ring radius r0 and height h (× R, from the head's bottom point on the
# axis), length and half-width (× R), curl table (share → radians from the head axis), cup table,
# outline (left side, [(t, w)]), tip (t, s), centre bulge, tuck, azimuth phase (radians).
def layer(count, r0, h, length, width, curl, cup, outline, tip=(1.0, 0.0), bulge=0.06, tuck=0.12, phase=0.0, centre=0.5):
    return dict(count=count, r0=r0, h=h, length=length, width=width, curl=curl, cup=cup, outline=outline, tip=tip, bulge=bulge, tuck=tuck, phase=phase, centre=centre)


def rlayer(count, r0, h, length, cover, curl, cup, outline, tip=(1.0, 0.0), bulge=0.04, tuck=0.12, phase=0.0, centre=0.5):
    """A layer of wrapped petals (rose, peony, carnation), drawn on a surface of revolution as the
    tulip's are: each petal's meridian starts at radius r0, height h (× R from the head's bottom
    point) and runs `length` (× R) at the angle table `curl` (radians from the axis); its
    half-width is `cover` × (π / count) radians (1 = edge to edge, more = overlapping), shaped by
    `outline`. Because the edges stay on the layer's surface, nested layers never cut through each
    other the way flat petals' straight edges would. `cup` (share → × R) moves the edges out
    (rolled back, +) or in (−); `bulge` (× R) pushes the centre vertex out; the left edge tucks
    `tuck` × radius under its neighbour."""
    return dict(count=count, r0=r0, h=h, length=length, cover=cover, curl=curl, cup=cup, outline=outline, tip=tip, bulge=bulge, tuck=tuck, phase=phase, centre=centre)


RAY_OUTLINE = ((0.32, 1.0), (0.78, 0.8))  # daisy and sunflower rays


# ---------------------------------------------------------------- helpers


def tilted_axis(tilt):
    """The head's axis: up, turned `tilt` radians toward the front (+Z)."""
    return Vector((0.0, math.cos(tilt), math.sin(tilt)))


def radial(axis, phi):
    """Unit vector across `axis` at azimuth phi (0 = toward the front, as kit.polar)."""
    u, v = frame_axes(axis)
    return (u * math.sin(phi) + v * math.cos(phi)).normalized()


def petal_layers(F, o, rng, axis, bottom, layers, turn=0.0):
    """Petal pieces for each layer round `axis` from the head's `bottom` point (sizes × R × the
    flower's `scale`)."""
    R = F["headRadius"] * o.get("scale", 1.0)
    pieces = []
    phase = 0.0
    for L in layers:
        n = L["count"]
        for k in range(n):
            phi = phase + L["phase"] + k * TAU / n + 0.06 * rng.uniform(-1, 1)
            out = radial(axis, phi)
            base = bottom + axis * (L["h"] * R) + out * (L["r0"] * R)
            frame = PetalFrame(base, axis, out, L["length"] * R, L["width"] * R, L["curl"], L["cup"])
            pieces.append(petal_sheet(frame, L["outline"], rng, tip=L["tip"], centre=(L["centre"], 0.0), bulge=L["bulge"], tuck=L["tuck"], jitter=o["jitter"]))
        phase += turn
    return pieces


def revolved_petals(F, o, rng, bottom, layers, turn=0.0, tilt=0.0):
    """Pieces for rlayer()s round the vertical axis through `bottom`, then turned `tilt` radians
    toward the front about `bottom`."""
    R = F["headRadius"] * o.get("scale", 1.0)
    jn, jt, ja = o["jitter"]
    rot = Quaternion(Vector((1.0, 0.0, 0.0)), tilt)
    pieces = []
    phase = 0.0
    for L in layers:
        steps = 12
        mer = [(0.0, L["r0"] * R, L["h"] * R)]
        r, y = mer[0][1], mer[0][2]
        for i in range(steps):
            th = kit.lerp_table(L["curl"], (i + 0.5) / steps)
            r += math.sin(th) * L["length"] * R / steps
            y += math.cos(th) * L["length"] * R / steps
            mer.append(((i + 1) / steps, r, y))

        def at(t):
            for (t0, r0, y0), (t1, r1, y1) in zip(mer, mer[1:]):
                if t0 <= t <= t1:
                    f = (t - t0) / (t1 - t0)
                    return r0 + (r1 - r0) * f, y0 + (y1 - y0) * f
            return mer[-1][1], mer[-1][2]

        n = L["count"]
        half = L["cover"] * math.pi / n
        for k in range(n):
            phi = phase + L["phase"] + k * TAU / n + 0.05 * rng.uniform(-1, 1)

            def pt(t, s, n_out=0.0, radial=1.0, free=True):
                if free:
                    t = min(1.0, max(0.0, t + jt * rng.uniform(-1, 1)))
                    s += ja * rng.uniform(-1, 1)
                    n_out += jn * R * rng.uniform(-1, 1) * 0.3
                rr, yy = at(t)
                th = kit.lerp_table(L["curl"], t)
                lift = kit.lerp_table(L["cup"], t) * R * s * s + n_out
                rr = rr * radial + lift * math.cos(th)
                yy = yy - lift * math.sin(th)
                return kit.polar(phi + s * half, rr, yy)

            left = [pt(t, -w, radial=1 - L["tuck"]) for t, w in L["outline"]]
            right = [pt(t, w) for t, w in L["outline"]]
            ring = [pt(0.0, 0.0, free=False)] + left + [pt(L["tip"][0], L["tip"][1])] + right[::-1]
            cen = pt(L["centre"], 0.0, L["bulge"] * R)
            verts = ring + [cen]
            m = len(ring)
            faces = [(m, (i + 1) % m, i) for i in range(m)]
            nrm = (verts[faces[0][1]] - verts[m]).cross(verts[faces[0][2]] - verts[m])
            if nrm.dot(Vector((math.sin(phi), 0.0, math.cos(phi)))) < 0:
                faces = [f[::-1] for f in faces]
            verts = [bottom + rot @ v for v in verts]
            pieces.append((verts, faces))
        phase += turn
    return pieces


def floor_cone(bottom, axis, radius, rise, rng, n=7):
    """A shallow faceted cone in Petal round the head's bottom point (apex `rise` up the axis): it
    closes the middle of a wrapped head, so no green (neck, hip, calyx) shows between the petals
    from above. One fan, n uneven triangles; a petal piece (verts, faces) for petals_object."""
    u, v = frame_axes(axis)
    ring = []
    for i in range(n):
        a = i * TAU / n + 0.2 * rng.uniform(-1, 1)
        ring.append(bottom + axis * (0.02 * radius) + (u * math.sin(a) + v * math.cos(a)) * (radius * (1 + 0.1 * rng.uniform(-1, 1))))
    verts = ring + [bottom + axis * rise]
    faces = [(n, i, (i + 1) % n) for i in range(n)]
    if (verts[faces[0][1]] - verts[n]).cross(verts[faces[0][2]] - verts[n]).dot(axis) < 0:
        faces = [f[::-1] for f in faces]
    return verts, faces


def fit_to_guide(F, groups, margin):
    """Shrink every (verts, faces) piece in `groups` toward the guide centre so the farthest vertex
    sits at `margin` × headRadius. Returns the scale (1 = it already fit)."""
    c, R = head_frame(F)
    far = max((p - c).length for pieces in groups for verts, _ in pieces for p in verts)
    k = min(1.0, margin * R / far)
    if k < 1.0:
        for pieces in groups:
            for verts, _ in pieces:
                for i, p in enumerate(verts):
                    verts[i] = c + (p - c) * k
    return k


def merged(pieces):
    """One (verts, faces) from many."""
    verts, faces = [], []
    for v, f in pieces:
        off = len(verts)
        verts += v
        faces += [tuple(i + off for i in face) for face in f]
    return verts, faces


def solid_object(name, coll, mat, pieces):
    """Closed pieces (blobs, florets, tubes) as one object, no shell."""
    verts, faces = merged(pieces)
    obj = kit.mesh_object(name, coll, verts, faces, mat)
    kit.finish(obj)
    return obj


def shell_object(name, coll, mat, pieces, thickness):
    verts, faces = merged(pieces)
    obj = kit.mesh_object(name, coll, verts, faces, mat)
    kit.solidify(obj, thickness)
    kit.finish(obj)
    return obj


def stem_and_neck(F, o, coll, mat, name, attach, attach_r, extra=(), neck=None):
    """The stem (`stem_sides`, origin at its bottom, one gentle bend) running on without a seam into
    a neck up to `attach` (the back of the head): one closed tube (kit.stem_tube), the same radius
    all the way and widening to `attach_r` only over its last stretch (`neck` = the share of the
    neck that widens; default: gradually over the whole neck). `extra` (verts, faces) closed pieces join it
    (thorns, branches)."""
    S, sr = F["stemLength"], o["stem_radius"] * F["stemRadius"]
    n = o["stem_sides"]
    verts, faces = [], []
    kink = Vector((o["kink"] * F["stemRadius"], o["kink_at"] * S, 0.0))
    top = Vector((0.0, S - o["receptacle_below"] * F["leafZone"], 0.0))
    mid = top.lerp(attach, 0.5 if neck is None else max(0.2, 1.0 - neck))
    mid_r = 0.55 * attach_r + 0.45 * sr if neck is None else sr * 0.9
    kit.stem_tube(verts, faces, [Vector((0, 0, 0)), kink, top, mid, attach], [sr, sr * 0.95, sr * 0.9, mid_r, attach_r], n)
    for ev, ef in extra:
        off = len(verts)
        verts += ev
        faces += [tuple(i + off for i in f) for f in ef]
    obj = kit.mesh_object(name, coll, verts, faces, mat)
    kit.finish(obj)
    return obj


def blob(centre, radii, axis, rng, rings=((0.55, 6), (0.0, 7)), jitter=0.12, bottom=True):
    verts, faces = [], []
    kit.faceted_blob(verts, faces, centre, radii, axis, rng, rings=rings, jitter=jitter, bottom=bottom)
    return verts, faces


def sepal_pieces(F, o, rng, axis, at, ring_r, count, length, droop=1.9, width=0.18):
    """Pointed green sepals round the head's bottom: base on a ring of radius ring_r round `at`,
    tip out and down. One folded diamond each (4 triangles)."""
    R = F["headRadius"]
    pieces = []
    for k in range(count):
        phi = k * TAU / count + rng.uniform(-0.2, 0.2) + 0.3
        out = radial(axis, phi)
        side = axis.cross(out).normalized()
        base = at + out * ring_r
        d = (axis * math.cos(droop) + out * math.sin(droop)).normalized()
        tip = base + d * (length * R * (1 + 0.15 * rng.uniform(-1, 1)))
        mid = base.lerp(tip, 0.42)
        nrm = d.cross(side).normalized()
        w = width * R
        verts = [base + side * (-w * 0.5), base + side * (w * 0.5), mid + side * w + nrm * (0.03 * R), mid - side * w + nrm * (0.03 * R), tip, mid + nrm * (0.06 * R)]
        # base L, base R, mid R, mid L, tip, ridge: a fan round the ridge
        ring = [0, 1, 2, 4, 3]
        faces = [(5, ring[(i + 1) % 5], ring[i]) for i in range(5)]
        f0 = faces[0]
        n0 = (verts[f0[1]] - verts[5]).cross(verts[f0[2]] - verts[5])
        if n0.dot(nrm) < 0:
            faces = [f[::-1] for f in faces]
        pieces.append((verts, faces))
    return pieces


def mats_for(kind, colours):
    """Petal.<kind> (recoloured), the shared Leaf and Stem, and Center.<kind> when the flower has
    one (colours: {"Petal": rgb, "Center"?: rgb})."""
    c = colours
    m = {
        "Petal": kit.get_mat(f"Petal.{kind}", c["Petal"], recoloured=True),
        "Leaf": kit.get_mat("Leaf", kit.LEAF),
        "Stem": kit.get_mat("Stem", kit.STEM),
    }
    if "Center" in c:
        m["Center"] = kit.get_mat(f"Center.{kind}", c["Center"])
    return m


def leaves(F, o, coll, mats, kind):
    return kit.build_leaves(F, o, coll, mats["Leaf"], f"{kind}_leaves")


def validator(F, o, parts, trees, kind, width_range, head_keys=("petals",), overlap_hard=False):
    def run():
        check = kit.Checker()
        hits = kit.overlaps(trees) if trees else []
        check(not hits, f"petals through one another: {len(hits)} of {len(trees) * (len(trees) - 1) // 2} pairs", hard=overlap_hard)
        names = ["Leaf", "Stem", f"Petal.{kind}"] + ([f"Center.{kind}"] if any(m.name == f"Center.{kind}" for ob in parts.values() for m in ob.data.materials) else [])
        kit.validate_common(F, o, parts, check, names, head_keys=head_keys, width_range=width_range)
        return check.ok

    return run


def head_bottom_y(pieces):
    return min(p.y for verts, _ in pieces for p in verts)


def rays(F, o, rng, axis, disc, rows):
    """Ray petals round a disc: each row a ring; in a row of one layer every other ray drops."""
    R = F["headRadius"]
    pieces = []
    for L in rows:
        n = L["count"]
        for k in range(n):
            phi = L["phase"] + k * TAU / n + 0.04 * rng.uniform(-1, 1)
            out = radial(axis, phi)
            drop = o.get("ray_drop", 0.0) * R * (k % 2) if len(rows) == 1 else 0.0
            base = disc + axis * (L["h"] * R - drop) + out * (L["r0"] * R)
            curl = tuple((t, a + (0.06 if drop else 0.0)) for t, a in L["curl"])
            frame = PetalFrame(base, axis, out, L["length"] * R, L["width"] * R, curl, L["cup"])
            pieces.append(petal_sheet(frame, L["outline"], rng, tip=L["tip"], centre=(L["centre"], 0.0), bulge=L["bulge"], tuck=0.0, jitter=o["jitter"]))
    return pieces
