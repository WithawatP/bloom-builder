"""Low-poly wrap models (paper + ribbon) for the bouquet builder (docs/plans/m6.1-wrap.md).

Run inside Blender (the MCP's execute-code tool, or `blender -b --python`):

    BB_ROOT = r"D:/Coding/bloom-builder"; BB_SIZES = ["large"]; BB_SHOTS = r"<dir>"
    exec(open(BB_ROOT + "/assets/blender/scripts/build_wrap.py").read())

Every dimension comes from assets/blender/bouquet-layout.json (generated from
apps/web/lib/builder/bouquet-layout.ts); OPTS only holds shape choices, as fractions of layout
values. Geometry is computed in the layout's space (Y-up, +Z is the front of the bouquet) and
mapped to Blender (Z-up, the front faces -Y) by to_bl(); the glTF exporter's +Y-up maps it back.
Angles go round the bouquet: 0 = front, +pi/2 = the viewer's right (+x), pi = back — the same
as angleOf() on the web.

Re-runnable and deterministic (seeded RNG): each run deletes and rebuilds the `wrap_<size>` and
`_guides_<size>` collections. The model contract (materials, COLOR_0 AO, origin at the bottom)
is in docs/SPEC.md §7 and apps/web/components/builder/scene/wrap/WrapModel.tsx.

Building blocks shared by both sizes:
  polyline()      the bottom edge: straight segments through keypoints snapped to columns
  mouth_height()  the top edge, from the layout's edge profile (V in front, M behind)
  build_sheet()   one sheet wrapped past a full turn: open gathered tail, neck gather, diagonal
                  creases, crumple, a flat overlap with one straight edge, fitted round the heads
  build_stems()   the short bundle of stem ends showing in the open bottom
  ribbon_strip()  the one ribbon primitive (a thin flat strip along a path)
  build_bow()     band sunk in the gather, two loops, knot, two tails, all ribbon_strip
"""

import json
import math
import os
import random

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

TAU = 2 * math.pi


def hex_srgb(h):
    return tuple(int(h[i : i + 2], 16) / 255 for i in (1, 3, 5))


# Base colours (packages/shared theme). Paper/PaperInner/Ribbon are recoloured by name on the
# web, so theirs only matter in Blender; Stems keeps its colour (sceneColors.foliage).
BASE_COLOURS = {
    "Paper": hex_srgb("#f1e8d8"),  # papers.cream
    "PaperInner": hex_srgb("#f1e8d8"),
    "Ribbon": hex_srgb("#f1e8d8"),
    "Stems": hex_srgb("#7d8f6e"),  # sceneColors.foliage
}
MATERIALS = ("Paper", "PaperInner", "Ribbon", "Stems")
# Screenshot colours only: papers.kraft, × PAPER_INNER_TONE, ribbons.salmon, foliage.
PREVIEW_COLOURS = (
    ("Paper", hex_srgb("#d8bf9f"), 1.0),
    ("PaperInner", hex_srgb("#d8bf9f"), 0.8),
    ("Ribbon", hex_srgb("#e9a593"), 1.0),
    ("Stems", hex_srgb("#7d8f6e"), 1.0),
)
# AO is remapped to lo..1 with a gentle curve (folds a little darker, never dirty).
AO_LO, AO_CURVE = 0.52, 1.2

# Shape of each size. Lengths are fractions of layout values, never absolute numbers.
OPTS = {
    "large": {
        "seed": 7,
        "tri_budget": 3000,
        # --- sheet
        "columns_per_turn": 28,
        "overlap_columns": 7,  # the outer turn past one full turn
        "end_neck": 0.35,  # angle of the sheet's free end at the neck…
        "end_top": -0.55,  # …and at the top: a diagonal overlap on the front-left
        "twist": 0.45,  # columns lean this many radians from neck to top: diagonal creases
        "thickness": 0.06,  # × neck.radius
        # --- fit round the heads
        # Above the highest head centre the paper stops widening and leans in by `wrap_in`
        # (share of its radius at the backdrop), so the back wraps the flowers.
        "wrap_in": 0.12,
        "fit": 0.04,  # crumple is centred: the base radius sits this × local radius inside
        # --- crumple (above the neck)
        "creases": 8,
        "crease": 0.1,  # ridge × local radius, depth varies 0.4–1
        "noise": 0.05,  # low-frequency bulges × local radius
        "jitter": 0.03,  # per-vertex × local radius: many small planes
        "row_jitter": 0.35,  # rows wander up/down by this share of their gap
        "edge_calm": 0.85,  # crumple eases off this much at the front edge (a straight V)
        "above_rows": (0.1, 0.25, 0.42, 0.6, 0.8, 1.0),
        # --- neck gather and the open tail under the bow
        "folds": 5,  # wide folds running out from the band, up and down
        "gather": 0.55,  # fold depth × neck.radius, deepest just above/below the band
        "gather_up": 0.5,  # folds relax into planes upward over × (mouth.radiusY − neck.y)
        "gather_down": 0.3,  # …and downward over × neck.y
        "neck_squeeze": 0.88,  # radius under the band × neck.radius
        "tail_puff": 0.3,  # bulge just under the band × neck.radius
        "tail_waist": 0.8,  # narrowest tail radius × neck.radius…
        "tail_waist_at": 0.35,  # …at this share of the tail height
        "tail_open": 0.8,  # open bottom radius × bottom.radius (flares out)
        "tail_folds": 0.22,  # the folds running on down the tail × neck.radius
        "tail_rows": (0.0, 0.15, 0.4, 0.7, 0.9),  # 0 = the bottom edge, 1 = the band
        # Uneven bottom edge: (angle, height × tail height). The 0 point is the origin; the
        # three low points are the flaps.
        "bottom_edge": [
            (0.5, 0.0),
            (1.5, 0.4),
            (2.55, 0.08),
            (3.3, 0.36),
            (-1.95, 0.12),
            (-0.75, 0.42),
        ],
        # --- stems in the open bottom
        "flap_flare": 0.35,  # flap tips flare out × neck.radius
        "stems": 5,
        "stem_radius": 0.17,  # × neck.radius
        "stem_peek": 0.14,  # stem ends sit this × tail height above the origin (±35 %)
        "stem_cut": 35,  # degrees the cut end slants
        "stem_splay": 0.35,  # ends spread this × the waist radius more than at the neck
        # --- bow
        "ribbon_width": 0.16,  # × mouth.radiusX (also the height of the squeezed collar)
        "ribbon_thickness": 0.02,  # × neck.radius: very thin
        "knot_angle": 0.0,  # front
        "bow_span": 1.8,  # both loops tip to tip × neck diameter
        "loop_puff": 0.55,  # front/back strands apart × ribbon width
        "loop_up": 8,  # degrees the loop tips rise
        "knot": (0.42, 0.28),  # knot half height / depth × ribbon width
        "knot_width": 0.6,  # × ribbon width
        "tail_end": (0.1, 0.2),  # tail ends this × neck.y above the bottom (left, right)
        "tail_lean": (0.4, 0.32),
        "tail_twist": 25,  # degrees
        "tail_off": 0.2,  # tails hang this × ribbon width off the paper
    },
}
# Small (1–3 stems, "Little-Bouquet"): the same sheet, bow and open tail as the large wrap, one
# narrow rolled sheet with a single back point (the layout's edge), on a smaller budget.
OPTS["small"] = {
    **OPTS["large"],
    "seed": 11,
    "tri_budget": 1800,
    "columns_per_turn": 18,
    "overlap_columns": 5,
    "creases": 6,
    "folds": 4,
    "above_rows": (0.06, 0.3, 0.55, 0.8, 1.0),
    "tail_rows": (0.0, 0.3, 0.65, 0.9),
    "neck_puff": 0.3,  # the cone barely widens above this low neck: puff it out over the band
    "fit": 0.03,
    # The layout's small bottom.radius is a closed point; the open tail is sized off the neck.
    "tail_open": 0.95,
    "tail_open_of": "neck",
    "stems": 3,
    "stem_radius": 0.17,
    # The tail under this low band is short: a smaller puff, or it reads as a ledge.
    "tail_puff": 0.12,
    "flap_flare": 0.25,
    "band_segments": 24,
    "loop_segments": 10,
    "knot_segments": 6,
    "tail_segments": 5,
    # Which positions show together (SMALL_LAYOUTS in apps/web/lib/builder/slots.ts): the
    # screenshots draw the head guides of each.
    "layouts": {1: ["center"], 2: ["topLeft", "topRight"], 3: ["topLeft", "topRight", "bottom"]},
}


# ---------------------------------------------------------------- layout


def root_dir():
    given = globals().get("BB_ROOT")
    if given:
        return given
    here = os.path.dirname(os.path.abspath(__file__))  # noqa: F821 (set when run as a file)
    return os.path.normpath(os.path.join(here, "..", "..", ".."))


def load_layout():
    with open(os.path.join(root_dir(), "assets", "blender", "bouquet-layout.json")) as f:
        return json.load(f)


def to_bl(v):
    """Layout (x, y-up, z-front) → Blender (x, -z, y)."""
    return Vector((v[0], -v[2], v[1]))


def vec(d):
    return (d["x"], d["y"], d["z"])


def polar(angle, r, y):
    return Vector((math.sin(angle) * r, y, math.cos(angle) * r))


def inner_radius(L, y, angle):
    """innerRadiusAt() of the web: radius of the inside of the paper at height y."""
    b, n, m = L["bottom"], L["neck"], L["mouth"]
    if y <= n["y"]:
        t = 1.0 if n["y"] == b["y"] else (y - b["y"]) / (n["y"] - b["y"])
        rx = rz = b["radius"] + t * (n["radius"] - b["radius"])
    else:
        t = (y - n["y"]) / (m["radiusY"] - n["y"])
        # Above the mouth the paper flares more gently, each way at its own rate.
        tx = 1 + (t - 1) * m["flareAbove"]["x"] if t > 1 else t
        tz = 1 + (t - 1) * m["flareAbove"]["z"] if t > 1 else t
        rx = n["radius"] + tx * (m["radiusX"] - n["radius"])
        rz = n["radius"] + tz * (m["radiusZ"] - n["radius"])
    return 1 / math.hypot(math.sin(angle) / rx, math.cos(angle) / rz)


def mouth_height(L, angle):
    """mouthHeightAt() of the web, read from the layout's edge profile (sampled every 2° and at
    every corner). The rule itself (V in front, straight seen from the front; M behind) lives only
    in bouquet-layout.ts — this only interpolates between its samples."""
    prof = L["mouth"]["edgeProfile"]
    a = wrap_angle(angle)
    pts = [(prof[-1][0] - TAU, prof[-1][1])] + [tuple(q) for q in prof]
    pts.append((prof[0][0] + TAU, prof[0][1]))
    a = min(max(a, pts[0][0]), pts[-1][0])  # the seam at ±π: rounding can step a hair outside
    for (a0, y0), (a1, y1) in zip(pts, pts[1:]):
        if a0 <= a <= a1:
            return y0 + (y1 - y0) * (a - a0) / (a1 - a0) if a1 > a0 else y0
    raise ValueError(angle)


def edge_corners(L):
    """Corners of the mouth edge as (angle, y): the V's bottom, both sides, the back points."""
    e = L["mouth"]["edge"]
    return [
        (e["front"]["angle"], e["front"]["y"]),
        (math.pi / 2, e["sides"]["right"]),
        (-math.pi / 2, e["sides"]["left"]),
    ] + [(q["angle"], q["y"]) for q in e["back"]]


def wrap_angle(a):
    return (a + math.pi) % TAU - math.pi


def ribbon_width(L, o):
    return o["ribbon_width"] * L["mouth"]["radiusX"]


def head_spheres(layout, size):
    """(name, centre, radius) of each head guide: a headRadius sphere on the head's base."""
    F = layout["flower"]
    out = []
    for name, h in layout[size]["heads"].items():
        c = Vector(vec(h["headBase"])) + Vector(vec(h["stemDirection"])) * F["headHeight"] / 2
        out.append((name, c, F["headRadius"]))
    return out


# ---------------------------------------------------------------- scene helpers


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def get_mat(name):
    """Principled, roughness 0.9, base colour from BASE_COLOURS. The recoloured materials
    multiply in the AO attribute `Col` so it shows in Blender; Stems keeps a plain base colour
    so the exporter writes it as baseColorFactor (the web multiplies COLOR_0 in for all)."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True  # closed shells → single-sided glTF
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    base = (*[srgb_to_linear(c) for c in BASE_COLOURS[name]], 1.0)
    if name == "Stems":
        bsdf.inputs["Base Color"].default_value = base
    else:
        attr = nt.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Col"
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        a, b = [s for s in mix.inputs if s.type == "RGBA"][:2]
        a.default_value = base
        nt.links.new(attr.outputs[0], b)
        nt.links.new([s for s in mix.outputs if s.type == "RGBA"][0], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.9
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    mat.diffuse_color = base
    return mat


def fresh_collection(name):
    old = bpy.data.collections.get(name)
    if old:
        for obj in list(old.all_objects):
            data = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            if isinstance(data, bpy.types.Mesh) and data.users == 0:
                bpy.data.meshes.remove(data)
        for child in list(old.children):
            bpy.data.collections.remove(child)
        bpy.data.collections.remove(old)
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    return coll


def mesh_object(name, coll, verts, faces, mats):
    """verts in layout space; faces wound counter-clockwise seen from the front side."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([to_bl(v) for v in verts], [], faces)
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set("use_smooth", [False] * len(me.polygons))
    me.validate()
    obj = bpy.data.objects.new(name, me)
    coll.objects.link(obj)
    return obj


def solidify_and_apply(obj, thickness, offset, material_offset=0, even=True):
    mod = obj.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = offset
    mod.use_even_offset = even
    mod.use_quality_normals = True
    mod.use_rim = True
    mod.material_offset = material_offset
    mod.material_offset_rim = material_offset
    dg = bpy.context.evaluated_depsgraph_get()
    new = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    old = obj.data
    obj.modifiers.clear()
    obj.data = new
    name = old.name
    bpy.data.meshes.remove(old)
    new.name = name  # after removing the old mesh, so it doesn't become "<name>.001"
    new.polygons.foreach_set("use_smooth", [False] * len(new.polygons))


def bvh_of(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.transform(obj.matrix_world)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


def ray_inner(tree, angle, y):
    """Distance from the axis to the first paper surface, outward at `angle`, height y."""
    hit = tree.ray_cast(to_bl((0, y, 0)), to_bl(polar(angle, 1, 0)), 1.0)
    return hit[3] if hit[0] is not None else None


def ray_outer(tree, angle, y, far=1.0):
    """Radius of the outermost paper surface at `angle`, height y (None = no paper there)."""
    hit = tree.ray_cast(to_bl(polar(angle, far, y)), -to_bl(polar(angle, 1, 0)), far)
    return far - hit[3] if hit[0] is not None else None


def outer_max(tree, angle, y, spread=0.0, default=0.0):
    rs = [ray_outer(tree, angle + da, y) for da in ((-spread, 0.0, spread) if spread else (0.0,))]
    rs = [r for r in rs if r]
    return max(rs) if rs else default


# ---------------------------------------------------------------- edges


def polyline(keys, base, step):
    """A closed edge round the bouquet (the bottom edge of the tail): straight segments through
    (angle, height) keys, each snapped to a column (angle base + i·step) so every corner is a
    sharp mesh vertex."""
    C = round(TAU / step)

    def snap(a):
        return base + (round(((a - base) % TAU) / step) % C) * step

    pts = sorted((snap(a), h) for a, h in keys)
    ext = [(pts[-1][0] - TAU, pts[-1][1])] + pts + [(pts[0][0] + TAU, pts[0][1])]

    def f(a):
        x = base + ((a - base) % TAU)
        for (a0, h0), (a1, h1) in zip(ext, ext[1:]):
            if a0 <= x <= a1:
                return h0 + (h1 - h0) * (x - a0) / (a1 - a0)
        raise ValueError(a)

    return f, pts, snap


# ---------------------------------------------------------------- paper


def build_sheet(layout, size, o, coll, mats):
    """One paper sheet wrapped a little more than one turn, solidified.

    Rows (bottom → top): the open tail under the bow (its bottom edge uneven, with flaps; it
    narrows under the band, then flares open), three collar rows the band squeezes, then rows
    from the collar to the top edge — the layout's mouth edge (mouth_height), each of its corners
    on a column. Columns of the inner turn lean by `twist` from the collar to the top, so creases
    on a column are straight diagonal lines. The outer turn (past one full turn) lies on the inner
    one, a hair off: under it the inner turn has no crumple, and the outer turn is an offset copy
    of that smooth surface, so the overlap ends in one straight diagonal edge.
    """
    L = layout[size]
    # One seeded generator per table, so changing one never reshuffles the others.
    rng_fold, rng_crease, rng_jit = (random.Random(o["seed"] * 10 + k) for k in (1, 2, 3))
    n_y, n_r = L["neck"]["y"], L["neck"]["radius"]
    rad_y = L["mouth"]["radiusY"]
    bottom_y = L["bottom"]["y"]
    w = ribbon_width(L, o)
    C, K = o["columns_per_turn"], o["overlap_columns"]
    step = TAU / C
    twist = o["twist"]
    start = o["end_neck"] - K * step  # unwrapped: the outer end at the neck is end_neck + 2π
    ov_neck = K * step
    ov_top = o["end_top"] - start - twist
    assert ov_top > 0, "end_top must be past the inner turn's start edge at the top"
    thick = o["thickness"] * n_r
    spiral = thick + 0.1 * n_r  # the outer turn sits a gap of 0.1 × neck.radius off the inner
    clear = 0.04 * n_r

    corners = edge_corners(L)
    peak_y = max(y for _, y in corners)
    y_fit = max(c.y for _, c, _ in head_spheres(layout, size))  # stop widening here

    def wall(y, a):
        """Layout inner radius, upright above the head centres and leaning in toward the top."""
        if y <= y_fit:
            return inner_radius(L, y, a)
        k = 1 - o["wrap_in"] * (y - y_fit) / (peak_y - y_fit)
        return inner_radius(L, y_fit, a) * k

    # Every corner of the edge gets a column: the nearest column leans up to half a column
    # further at the top so it lands on the corner; the lean fades between corner columns.
    marks = {}
    for a, _ in corners:
        x = ((a - start - twist) % TAU) / step
        i = round(x) % C
        assert i not in marks, "two edge corners on one column: raise columns_per_turn"
        marks[i] = (x - round(x)) * step
    marked = sorted(marks)

    def warp(i):
        c = i % C
        prev = max((k for k in marked if k <= c), default=marked[-1] - C)
        nxt = min((k for k in marked if k > c), default=marked[0] + C)
        dp, dn = marks[prev % C], marks[nxt % C]
        return dp if prev == c else dp + (dn - dp) * (c - prev) / (nxt - prev)

    def col_angle(i, s):
        return start + i * step + (twist + warp(i)) * s

    y_lo, y_hi = n_y - w / 2, n_y + w / 2  # the band
    tail_h = y_lo - bottom_y
    bottom, _, _ = polyline(
        [(a, bottom_y + f * tail_h) for a, f in o["bottom_edge"]], start, step
    )
    flap_span = max(f for _, f in o["bottom_edge"]) * tail_h  # notch height over the tips
    r_waist, t_w = o["tail_waist"] * n_r, o["tail_waist_at"]
    r_open = o["tail_open"] * (n_r if o.get("tail_open_of") == "neck" else L["bottom"]["radius"])

    def tail_r(t):
        if t < t_w:  # flares open toward the bottom
            return r_waist + (r_open - r_waist) * ((t_w - t) / t_w) ** 2
        u = (t - t_w) / (1 - t_w)
        return r_waist + (n_r - r_waist) * u * u

    af = o["gather"] * n_r
    dec_up, dec_dn = o["gather_up"] * (rad_y - n_y), o["gather_down"] * n_y

    def from_band(y):
        """(distance from the band, how fast its folds relax there); 0 under the band."""
        if y > y_hi:
            return y - y_hi, dec_up
        if y < y_lo:
            return y_lo - y, dec_dn
        return 0.0, 1.0

    rows = [("tail", t) for t in o["tail_rows"]]
    rows += [("collar", y_lo), ("collar", n_y), ("collar", y_hi)]
    rows += [("s", s) for s in o["above_rows"]]
    R = len(rows)
    s_list = [0.0] + list(o["above_rows"])
    t_list = list(o["tail_rows"]) + [1.0]

    # Per-column tables: both turns share them, and runs repeat exactly.
    def accordion(n, depth_lo):
        """Per-column depth of n broad folds round the turn: each ridge and the valley between
        two ridges sit on a column and the paper runs straight between them, so the surface is
        one continuous sheet of wide planes (never separate ribs). Ridges vary in depth."""
        spacing = C / n
        ridges = sorted({round(k * spacing + rng_fold.uniform(-0.2, 0.2) * spacing) % C for k in range(n)})
        depths = [rng_fold.uniform(depth_lo, 1.0) for _ in ridges]
        tab = [0.0] * C
        for k, (p0, d0) in enumerate(zip(ridges, depths)):
            p1, d1 = ridges[(k + 1) % len(ridges)], depths[(k + 1) % len(ridges)]
            span = (p1 - p0) % C or C
            valley = max(1, round(span / 2))
            for x in range(span):
                tab[(p0 + x) % C] = (
                    d0 * (1 - x / valley) if x <= valley else d1 * (x - valley) / (span - valley)
                )
        return tab

    broad_tab = accordion(o["folds"], 0.45)  # 4–6 wide folds running out from the band
    fine_tab = accordion(2 * o["folds"], 0.3)  # tighter wrinkles right at the band
    crease_tab = [0.0] * C
    for c in rng_crease.sample(range(C), o["creases"]):
        crease_tab[c] = rng_crease.uniform(0.4, 1.0)
    jit = [[rng_jit.random() for _ in range(R)] for _ in range(C)]
    jit_y = [[rng_jit.uniform(-1, 1) for _ in range(R)] for _ in range(C)]
    phases = [rng_jit.uniform(0, TAU) for _ in range(3)]

    def s_of(j):
        kind, val = rows[j]
        return val if kind == "s" else 0.0

    def overlap(s):
        """Angle the outer turn covers past the inner turn's start edge, at row height s."""
        return ov_neck + (ov_top - ov_neck) * s

    def bumps(a, s):
        """Low-frequency crumple, 0..1, the same function on both turns."""
        b = sum(math.sin(k * a + phases[m] + (m + 1) * math.pi * s) for m, k in enumerate((2, 3, 4)))
        return (1 + b / 3) / 2 * min(1.0, s / 0.2)

    def calm(a, s):
        """Less crumple along the top of the front, so the V's arms stay straight."""
        return 1 - o["edge_calm"] * max(0.0, (s - 0.8) / 0.2) * max(0.0, math.cos(a)) ** 0.3

    inner = [[None] * R for _ in range(C + 1)]  # (angle, y, r)
    for i in range(C + 1):
        c = i % C
        for j, (kind, val) in enumerate(rows):
            s = s_of(j)
            a = col_angle(i, s)
            # 0 under the outer turn (it lies flat there), 1 from a column past its free edge.
            free = min(1.0, max(0.0, (a - start - twist * s - overlap(s)) / step)) if kind == "s" else 1.0
            if kind == "tail":
                y0 = bottom(a)
                # Straight rows: the bottom edge is clean straight lines between its corners.
                y = y0 + val * (y_lo - y0)
                # The squeeze pushes the paper out right under the band.
                local = tail_r(val) + o["tail_puff"] * n_r * math.exp(-(y_lo - y) / (0.12 * n_y))
            elif kind == "collar":
                y = val
                local = o["neck_squeeze"] * n_r  # the band pulls the neck in
            else:
                top = mouth_height(L, a)
                y = y_hi + s * (top - y_hi)
                if s < 1:  # rows wander so the facets are not horizontal bands
                    k = s_list.index(s)
                    gap = min(s - s_list[k - 1], s_list[k + 1] - s)
                    y += o["row_jitter"] * 0.5 * gap * (top - y_hi) * jit_y[c][j] * free
                # The squeeze pushes the paper out right above the band too (neck_puff).
                local = wall(y, a) + o.get("neck_puff", 0.0) * n_r * math.exp(-(y - y_hi) / (0.12 * n_y))
            r = local + thick + clear + spiral * i / C
            d, dec = from_band(y)
            far = math.exp(-d / dec)  # the broad folds relax into planes away from the band
            near = math.exp(-d / (0.35 * dec))  # the tight wrinkles only right at it
            # Under the band the paper is pressed smooth (the folds start at its edges), so the
            # ribbon lies on it all the way round and never sinks into a fold.
            if kind != "collar":
                r += af * (broad_tab[c] * far + 0.5 * fine_tab[c] * near)
            if kind == "tail":
                # The same folds run on down the tail as wide planes, easing off at the edge…
                ease = 0.4 + 0.6 * min(1.0, val / 0.4)
                r += o["tail_folds"] * n_r * (local / n_r) * broad_tab[c] * (1 - far) * ease
                # …where each flap flares out: most at its tip, none at the notches between.
                flap = 1 - (bottom(a) - bottom_y) / flap_span
                r += o["flap_flare"] * n_r * flap * (1 - val) ** 2
            elif kind == "s":
                fade = min(1.0, s / 0.15) * (1 - 0.5 * max(0.0, (s - 0.85) / 0.15))
                cw = free * calm(a, s)
                # Centre the crumple on the wall (not at the front: the front head leans out).
                r -= o["fit"] * local * fade * (1 - max(0.0, math.cos(a)) ** 2)
                r += o["crease"] * local * crease_tab[c] * fade * cw
                r += o["noise"] * local * bumps(a, s) * cw
                r += o["jitter"] * local * jit[c][j] * cw
            inner[i][j] = (a, y, r)

    def inner_at(a, j):
        """(y, r) of the inner turn's surface at angle a (unwrapped into the inner turn), row j."""
        col = [inner[i][j] for i in range(C + 1)]
        i0 = 0
        while i0 < C - 1 and col[i0 + 1][0] < a:
            i0 += 1
        p, q = col[i0], col[i0 + 1]
        f = min(1.0, max(0.0, (a - p[0]) / (q[0] - p[0])))
        return p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f

    outer = []
    for i in range(C + 1, C + K + 1):
        col = []
        for j, (kind, _) in enumerate(rows):
            s = s_of(j)
            a = start + TAU + twist * s + (i - C) / K * overlap(s)
            y, r = inner_at(a - TAU, j)
            r += spiral  # just off the inner turn: no z-fighting, no step at the edge
            if kind == "s":  # the outer turn's own gentle crumple (a smooth function: no jaggies)
                r += o["noise"] * wall(y, a) * bumps(a, s) * calm(a, s)
            col.append((a, y, r))
        outer.append(col)

    verts, faces, grid = [], [], []
    for col in inner + outer:
        ids = []
        for a, y, r in col:
            ids.append(len(verts))
            verts.append(polar(a, r, y))
        grid.append(ids)
    for i in range(len(grid) - 1):
        for j in range(R - 1):
            faces.append((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))

    paper = mesh_object(f"{coll.name}_paper", coll, verts, faces, [mats["Paper"], mats["PaperInner"]])
    # Normals point out; offset -1 grows the shell inward, so the inside is PaperInner.
    solidify_and_apply(paper, thick, -1.0, material_offset=1, even=False)
    for v in paper.data.vertices:  # nothing below the origin
        v.co.z = max(v.co.z, bottom_y)
    return paper, {"w": w, "r_waist": r_waist, "tail_h": tail_h}


def build_floor(L, coll, mats, tree):
    """PaperInner floor under the bottom of the front V (so it never shows above the edge), both
    sides (the bottom of the wrap is open)."""
    n_y, low = L["neck"]["y"], L["mouth"]["edge"]["front"]["y"]
    y = low - 0.12 * (low - n_y)
    k = 16
    ring = []
    for i in range(k):
        a = i / k * TAU
        r = ray_inner(tree, a, y) or inner_radius(L, y, a)
        ring.append((a, r * 0.95))
    dome = 0.04 * (low - n_y)
    under = 0.01 * (low - n_y)
    verts = [Vector((0.0, y + dome, 0.0))] + [polar(a, r, y) for a, r in ring]
    verts += [Vector((0.0, y + dome - under, 0.0))] + [polar(a, r, y - under) for a, r in ring]
    faces = [(0, 1 + i, 1 + (i + 1) % k) for i in range(k)]
    b = k + 1
    faces += [(b, b + 1 + (i + 1) % k, b + 1 + i) for i in range(k)]
    return mesh_object(f"{coll.name}_floor", coll, verts, faces, [mats["PaperInner"]])


def build_stems(layout, size, o, coll, mats, sheet):
    """A loose bundle of stem ends in the open bottom: `stems` six-sided stems, a little splayed
    (closer together toward the neck), each ending at its own height in a slanted cut. They run
    up to the neck, out of sight; only their ends show in the bottom opening."""
    L = layout[size]
    rng = random.Random(o["seed"] + 2)
    n_y, n_r = L["neck"]["y"], L["neck"]["radius"]
    sr = o["stem_radius"] * n_r
    room = sheet["r_waist"] - 1.6 * sr  # the bundle passes the tail's waist
    n = o["stems"]
    spots = [(0.0, 0.0)] if n % 2 else []
    k = n - len(spots)
    spots += [(TAU * i / k + 0.4, 0.62) for i in range(k)]
    cut = math.tan(math.radians(o["stem_cut"])) * sr
    verts, faces = [], []
    for angle, frac in spots:
        jitter = rng.uniform(-0.25, 0.25)
        top = polar(angle + jitter, room * frac * 0.5, n_y)
        low = polar(angle + jitter, room * frac * (1 + o["stem_splay"]) * 0.75, 0.0)
        low.y = L["bottom"]["y"] + o["stem_peek"] * sheet["tail_h"] * rng.uniform(0.65, 1.35)
        axis = (top - low).normalized()
        side = axis.cross(Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))).normalized()
        fwd = axis.cross(side)
        spin = rng.uniform(0, TAU)
        base = len(verts)
        for ring_point, slant in ((low, 1.0), (top, 0.0)):
            for m in range(6):
                t = spin + TAU * m / 6
                off = side * math.cos(t) * sr + fwd * math.sin(t) * sr
                # The cut end is a plane slanting along `side`.
                verts.append(ring_point + off + axis * cut * math.cos(t) * slant)
        for m in range(6):
            q0, q1 = base + m, base + (m + 1) % 6
            faces.append((q0, q1, q1 + 6, q0 + 6))
        faces.append(tuple(base + m for m in reversed(range(6))))  # the cut end
    obj = mesh_object(f"{coll.name}_stems", coll, verts, faces, [mats["Stems"]])
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    return obj


# ---------------------------------------------------------------- ribbon


def ribbon_strip(verts, faces, path, width, twist=0.0, side=None, closed=False):
    """The one ribbon primitive: a flat strip along `path` (layout points). Every part of the
    bow (band, loops, knot, tails) is made with it and solidified very thin, so it is all the same
    ribbon. Across the strip lies `side` (default up; a vector or one per point), kept square to
    the path, then turned round the path by `twist` (total radians from start to end, or a
    function of 0..1). `width` is a number or a function of 0..1. Returns each row's
    (left, right) vertex indices."""
    n = len(path)
    rows = []
    for k, p in enumerate(path):
        u = k / (n - 1) if n > 1 else 0.0
        if closed:
            t = path[(k + 1) % n] - path[k - 1]
        else:
            t = path[min(k + 1, n - 1)] - path[max(k - 1, 0)]
        t.normalize()
        sv = side[k] if isinstance(side, list) else (side or Vector((0, 1, 0)))
        sv = sv - t * sv.dot(t)
        sv = sv.normalized() if sv.length > 1e-6 else t.orthogonal().normalized()
        tw = twist(u) if callable(twist) else twist * u
        if tw:
            sv = Matrix.Rotation(tw, 3, t) @ sv
        hw = (width(u) if callable(width) else width) / 2
        rows.append((len(verts), len(verts) + 1))
        verts.append(p - sv * hw)
        verts.append(p + sv * hw)
    for k in range(n if closed else n - 1):
        (a0, a1), (b0, b1) = rows[k], rows[(k + 1) % n]
        faces.append((a0, b0, b1, a1))
    return rows


def build_bow(layout, size, o, coll, mats, tree):
    """The bow of bouquet4.png, all one thin ribbon (ribbon_strip): a flat band sunk in the
    squeezed neck; at `knot_angle` two loops spread left and right with their broad face to the
    front, a short knot wrapped round the middle, and two tails from under the knot hanging out
    to the sides, down to about the bottom of the bouquet, ends cut diagonally."""
    L = layout[size]
    n_y, n_r = L["neck"]["y"], L["neck"]["radius"]
    w = ribbon_width(L, o)
    thick = o["ribbon_thickness"] * n_r
    gap = 0.02 * n_r + thick / 2
    up = Vector((0, 1, 0))
    verts, faces = [], []

    def radial(a):
        return polar(a, 1, 0)

    def tangent(a):
        return Vector((math.cos(a), 0, -math.sin(a)))  # towards larger angles

    def off_paper(p, clearance):
        a = math.atan2(p.x, p.z)
        need = outer_max(tree, a, p.y, spread=0.12) + clearance
        rxz = math.hypot(p.x, p.z)
        if rxz < need:
            p.x, p.z = p.x * need / rxz, p.z * need / rxz
        return p

    # Band: flat, as wide as the squeezed collar, resting on the paper under it.
    seg = o.get("band_segments", 24)
    band, path = [], []
    for i in range(seg):
        a = i / seg * TAU
        r = max(outer_max(tree, a, n_y + dy, spread=math.pi / seg / 2) for dy in (-w / 2, 0, w / 2))
        r = r / math.cos(math.pi / seg) + gap
        band.append((a, r))
        path.append(polar(a, r, n_y))
    ribbon_strip(verts, faces, path, w, side=up, closed=True)
    band_out = max(r for _, r in band) + thick / 2

    ka = o["knot_angle"]
    n0, t0 = radial(ka), tangent(ka)
    ky, kz = o["knot"][0] * w, o["knot"][1] * w
    centre = polar(ka, band_out + kz + thick, n_y)

    # Loops: out along the side and back, front strand toward the camera, back strand behind;
    # the ribbon's width stays upright so its broad face shows. Belly a little wider, narrower
    # (gathered) at the knot and at the flattened tip.
    span = o["bow_span"] * n_r  # each loop: half of bow_span × neck diameter
    depth = o["loop_puff"] * w
    rise = math.tan(math.radians(o["loop_up"]))
    n_loop = o.get("loop_segments", 14)

    def loop_w(u):
        e = (1 - math.cos(u * TAU)) / 2  # 0 at the knot, 1 at the tip
        return w * (0.7 + 0.6 * math.sin(math.pi * e) - 0.35 * e**3)  # full belly, flat tip

    for side in (-1, 1):
        path = []
        for i in range(n_loop + 1):
            th = i / n_loop * TAU
            along = span * (1 - math.cos(th)) / 2
            p = centre + t0 * side * along + n0 * depth * math.sin(th) + up * along * rise
            path.append(off_paper(p, gap + 0.5 * thick))
        ribbon_strip(verts, faces, path, loop_w, side=up)

    # Knot: a short piece wrapped round the middle of the bow (front, over, behind, under).
    nk = o.get("knot_segments", 8)
    path = [
        centre + up * ky * math.cos(TAU * k / nk) + n0 * kz * math.sin(TAU * k / nk) for k in range(nk)
    ]
    ribbon_strip(verts, faces, path, o["knot_width"] * w, side=t0, closed=True)

    # Tails: from under the knot, out to the sides, down to about the bottom, a little twist.
    start = centre - up * ky
    for k_side, side in enumerate((-1, 1)):
        direction = (-up + t0 * side * o["tail_lean"][k_side] + n0 * 0.1).normalized()
        end_y = L["bottom"]["y"] + o["tail_end"][k_side] * n_y
        length = (start.y - end_y) / -direction.y
        segs = o.get("tail_segments", 7)
        path = []
        for k in range(segs + 1):
            p = start + direction * length * k / segs
            path.append(off_paper(p, gap + o["tail_off"] * w * min(1.0, k / 2)))
        twist = math.radians(o["tail_twist"]) * side
        rows = ribbon_strip(verts, faces, path, w, twist=twist, side=t0)
        # Diagonal cut: one corner of the last row up the tail, the other down.
        (left, right), d = rows[-1], (path[-1] - path[-2]).normalized() * 0.45 * w * side
        verts[left], verts[right] = verts[left] - d, verts[right] + d

    # Nothing of the ribbon under the paper: every vertex at least half the ribbon's thickness
    # and a hair outside the outermost paper round it (a little either side, so a fold between
    # two vertices cannot poke through the face between them either).
    clearance = thick / 2 + 0.03 * n_r

    def deficit(q, spread=0.0):
        r = math.hypot(q.x, q.z)
        return outer_max(tree, math.atan2(q.x, q.z), q.y, spread=spread) + clearance - r

    def push(k, by):
        v = verts[k]
        r = math.hypot(v.x, v.z)
        if r > 1e-9:
            verts[k] = Vector((v.x * (r + by) / r, v.y, v.z * (r + by) / r))

    for k, v in enumerate(verts):
        d = deficit(v, spread=0.06)
        if d > 0:
            push(k, d)
    # A long face can still cut across a bump in the paper between its corners: check its edge
    # midpoints and centre too, and push the whole face out until none is under.
    for _ in range(6):
        moved = False
        for f in faces:
            ring = [verts[k] for k in f]
            samples = [(ring[m] + ring[(m + 1) % len(ring)]) / 2 for m in range(len(ring))]
            samples.append(sum(ring, Vector()) / len(ring))
            worst = max(deficit(q) for q in samples)
            if worst > 0:
                for k in f:
                    push(k, worst)
                moved = True
        if not moved:
            break
    ribbon = mesh_object(f"{coll.name}_ribbon", coll, verts, faces, [mats["Ribbon"]])
    solidify_and_apply(ribbon, thick, 0.0)  # very thin, so the backs of loops/tails are solid
    return ribbon, {"band": band, "thick": thick, "w": w, "obj": ribbon}


# ---------------------------------------------------------------- guides


def build_guides(layout, size, coll):
    for name, centre, radius in head_spheres(layout, size):
        h = layout[size]["heads"][name]
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=6, radius=radius)
        me = bpy.data.meshes.new(f"_head_{size}_{name}")
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(f"_head_{size}_{name}", me)
        obj.location = to_bl(centre)
        # A thin cage, so screenshots show the paper behind the head.
        cage = obj.modifiers.new("Cage", "WIREFRAME")
        cage.thickness = 0.0012
        coll.objects.link(obj)
        a, b = to_bl(vec(h["stemBottom"])), to_bl(vec(h["headBase"]))
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=4, radius1=0.003, radius2=0.003, depth=1)
        me = bpy.data.meshes.new(f"_stem_{size}_{name}")
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(f"_stem_{size}_{name}", me)
        axis = b - a
        obj.matrix_world = (
            Matrix.Translation((a + b) / 2)
            @ Vector((0, 0, 1)).rotation_difference(axis.normalized()).to_matrix().to_4x4()
            @ Matrix.Diagonal((1, 1, axis.length, 1))
        )
        coll.objects.link(obj)


# ---------------------------------------------------------------- AO


def bake_ao(objs, L):
    scene = bpy.context.scene
    prev_engine = scene.render.engine
    try:
        scene.render.engine = "CYCLES"
    except TypeError as e:
        raise RuntimeError(f"Cycles is needed for the AO bake: {e}")
    scene.cycles.samples = 64
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.light_settings.distance = 0.25 * L["mouth"]["radiusX"]
    hidden = {}
    for ob in scene.objects:
        if ob not in objs:
            hidden[ob.name] = ob.hide_render
            ob.hide_render = True
    for ob in objs:
        me = ob.data
        attr = me.color_attributes.get("Col") or me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
        me.color_attributes.active_color = attr
        me.color_attributes.render_color_index = me.color_attributes.active_color_index
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    try:
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    finally:
        for name, value in hidden.items():
            scene.objects[name].hide_render = value
        scene.render.engine = prev_engine
    for ob in objs:
        attr = ob.data.color_attributes["Col"]
        cols = [0.0] * (len(attr.data) * 4)
        attr.data.foreach_get("color", cols)
        for i in range(0, len(cols), 4):
            for c in range(3):
                cols[i + c] = AO_LO + (1 - AO_LO) * cols[i + c] ** AO_CURVE
            cols[i + 3] = 1.0
        attr.data.foreach_set("color", cols)


# ---------------------------------------------------------------- validation


def fib_sphere(n):
    pts = []
    g = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        y = 1 - 2 * (i + 0.5) / n
        r = math.sqrt(1 - y * y)
        pts.append(Vector((math.cos(g * i) * r, y, math.sin(g * i) * r)))
    return pts


def top_profile(paper, bins=360, samples=12):
    """Highest paper point per angle bin (layout angles), sampled along every mesh edge so the
    straight top-edge segments between columns are measured, not just their corners."""
    prof = [None] * bins
    co = [paper.matrix_world @ v.co for v in paper.data.vertices]
    for e in paper.data.edges:
        p0, p1 = co[e.vertices[0]], co[e.vertices[1]]
        # Enough samples that no bin is skipped, however wide the edge.
        span = abs(wrap_angle(math.atan2(p1.x, -p1.y) - math.atan2(p0.x, -p0.y)))
        n = max(samples, int(span / TAU * bins * 2) + 1)
        for k in range(n + 1):
            p = p0.lerp(p1, k / n)  # Blender (x, -z, y)
            a = math.atan2(p.x, -p.y)
            b = int((a + math.pi) / TAU * bins) % bins
            if prof[b] is None or p.z > prof[b][0]:
                prof[b] = (p.z, a, math.hypot(p.x, p.y), p.x)  # height, angle, radius, x
    return prof


def validate(layout, size, objs, paper, stems, bow):
    S, F, o = layout[size], layout["flower"], OPTS[size]
    hh, R = F["headHeight"], F["headRadius"]
    ok = True

    def check(cond, msg):
        nonlocal ok
        ok &= bool(cond)
        print(("PASS " if cond else "FAIL ") + msg)

    for ob in objs:
        ob.data.calc_loop_triangles()
    tris = {ob.name.replace(f"wrap_{size}_", ""): len(ob.data.loop_triangles) for ob in objs}
    total = sum(tris.values())
    check(total <= o["tri_budget"], f"triangles {total} <= {o['tri_budget']} {tris}")

    names = sorted({m.name for ob in objs for m in ob.data.materials})
    check(names == sorted(MATERIALS), f"materials {names}")

    zs = [(ob.matrix_world @ v.co).z for ob in objs for v in ob.data.vertices]
    check(abs(min(zs)) < 1e-6, f"origin at the lowest point (min y = {min(zs):.6f})")

    # The top edge, measured on the mesh, against the layout's rule.
    prof_all = top_profile(paper)
    prof = [q for q in prof_all if q]

    def edge_at(a):
        return prof_all[int((wrap_angle(a) + math.pi) / TAU * len(prof_all)) % len(prof_all)]

    # Every top vertex is on the rule; between columns the mesh runs straight (a chord), which on
    # the steepest corners reads a few mm off when measured by angle.
    off = max(abs(q[0] - mouth_height(S, q[1])) for q in prof)
    check(off <= 0.006, f"top edge follows the layout's mouth edge (max off {off * 1000:.1f} mm)")
    e = S["mouth"]["edge"]
    v = edge_at(e["front"]["angle"])
    for side_a, label in ((-math.pi / 2, "left"), (math.pi / 2, "right")):
        sd = edge_at(side_a)
        x0, y0, x1, y1 = v[3], v[0], sd[3], sd[0]
        span = math.hypot(x1 - x0, y1 - y0)
        lo, hi = sorted((e["front"]["angle"], side_a))
        dev = max(
            abs((x1 - x0) * (y0 - q[0]) - (x0 - q[3]) * (y1 - y0)) / span
            for q in prof
            if lo <= q[1] <= hi
        )
        check(dev <= 0.005, f"front V: {label} arm straight seen from the front (off {dev * 1000:.1f} mm)")
    max_base = max(h["headBase"]["y"] for h in S["heads"].values())
    for a, y in [(q["angle"], q["y"]) for q in e["back"]]:
        h = edge_at(a)[0]
        if y >= S["backdropY"]:
            check(h >= S["backdropY"] - 1e-4, f"back point at {math.degrees(a):.0f}°: {h:.4f} >= backdropY")
        else:
            check(
                h >= max_base + hh / 2,
                f"back valley at {math.degrees(a):.0f}°: {h:.4f} >= top head base + headHeight/2",
            )
    head_top = max(h["headBase"]["y"] + hh for h in S["heads"].values())
    check(max(q[0] for q in prof) > head_top, f"paper rises above every head top ({head_top:.4f})")
    # The points rise rather than lean out: no part of the top edge reaches far past the mouth.
    reach = max(q[2] for q in prof if q[0] > min(q2["y"] for q2 in e["back"]))
    wide = max(S["mouth"]["radiusX"], S["mouth"]["radiusZ"]) + 2 * R
    check(reach <= wide, f"top edge stays upright (reach {reach:.3f} <= {wide:.3f})")

    tree = bvh_of(paper)
    paper_verts = [paper.matrix_world @ v.co for v in paper.data.vertices]
    samples = fib_sphere(300)
    far = {}  # angle bin → farthest head point (radius, angle, y)
    for name, centre, radius in head_spheres(layout, size):
        base = vec(S["heads"][name]["headBase"])
        # In the paper, or (the rows in the front V) only so far above its edge that the
        # flower's own leaves cover the bare stem.
        bare = base[1] - edge_at(math.atan2(base[0], base[2]))[0]
        check(
            bare <= F["leafZone"],
            f"{name}: head base {'above' if bare > 0 else 'below'} the edge by "
            f"{abs(bare) * 1000:.0f} mm (bare stem <= leafZone)",
        )
        c_bl = to_bl(centre)
        inside = sum(1 for p in paper_verts if (p - c_bl).length < radius)
        worst = 0.0
        for u in samples:
            p = centre + u * radius
            a, rxz = math.atan2(p.x, p.z), math.hypot(p.x, p.z)
            b = int((a + math.pi) / TAU * 36) % 36
            if b not in far or rxz > far[b][0]:
                far[b] = (rxz, a, p.y)
            wall = ray_inner(tree, a, p.y)
            if wall is not None:
                worst = max(worst, rxz - wall)
        check(
            inside == 0 and worst <= 0,
            f"{name}: crumpled wall clear of the head (verts inside {inside}, "
            f"worst {worst * 1000:.1f} mm)",
        )
    # Fit: room between the heads' outline and the paper, all round (where paper is there).
    margins = []
    for rxz, a, y in far.values():
        wall = ray_inner(tree, a, y)
        if wall is not None:
            margins.append((wall - rxz) / R)
    margins.sort()
    med = margins[len(margins) // 2]
    check(
        0.25 <= med <= 0.9,
        f"paper fits round the heads: margin median {med:.2f} × headRadius "
        f"(range {margins[0]:.2f}–{margins[-1]:.2f}, {len(margins)} directions)",
    )

    # Stems sit inside the open tail.
    out = 0
    for v in stems.data.vertices:
        p = stems.matrix_world @ v.co
        wall = ray_inner(tree, math.atan2(p.x, -p.y), p.z)
        out += wall is not None and math.hypot(p.x, p.y) > wall
    check(out == 0, f"stem bundle inside the paper ({out} vertices outside)")

    # The band squeezes the gather: it rests on the paper, which bulges past it above and below.
    n_y, w, thick = S["neck"]["y"], bow["w"], bow["thick"]
    n_r = S["neck"]["radius"]
    gaps, above, below, band_outer = [], [], [], []
    for a, r in bow["band"]:
        gaps.append(r - thick / 2 - max(outer_max(tree, a, n_y + dy) for dy in (-w / 2, 0, w / 2)))
        # Just past the band edges.
        above.append(outer_max(tree, a, n_y + 0.75 * w))
        below.append(outer_max(tree, a, n_y - 0.75 * w))
        band_outer.append(r + thick / 2)
    check(
        max(gaps) <= 0.15 * n_r,
        f"band rests on the paper (gap {min(gaps) * 1000:.1f}–{max(gaps) * 1000:.1f} mm)",
    )
    up_share = sum(1 for x, b in zip(above, band_outer) if x > b) / len(above)
    dn_share = sum(1 for x, b in zip(below, band_outer) if x > b) / len(below)
    check(
        up_share >= 0.75 and dn_share >= 0.75,
        f"paper bulges past the band (above {up_share:.0%}, below {dn_share:.0%} of the way round)",
    )
    # No part of the ribbon under the paper: its vertices, edge midpoints and face centres all
    # lie outside the outermost paper surface at their angle and height.
    rib = bow["obj"]
    rco = [rib.matrix_world @ v.co for v in rib.data.vertices]
    pts = list(rco)
    pts += [(rco[e.vertices[0]] + rco[e.vertices[1]]) / 2 for e in rib.data.edges]
    pts += [sum((rco[i] for i in f.vertices), Vector()) / len(f.vertices) for f in rib.data.polygons]
    under = 0
    deepest = 0.0
    for q in pts:
        a = math.atan2(q.x, -q.y)
        ro = ray_outer(tree, a, q.z)
        if ro is not None and math.hypot(q.x, q.y) < ro - 0.0002:
            under += 1
            deepest = max(deepest, ro - math.hypot(q.x, q.y))
    check(
        under == 0,
        f"ribbon nowhere under the paper ({under} of {len(pts)} points, deepest {deepest * 1000:.1f} mm)",
    )
    # Bow: the loops span 1.6–2 × the neck diameter; the tails reach about the bottom.
    rib = [bow["obj"].matrix_world @ v.co for v in bow["obj"].data.vertices]
    xs = [p.x for p in rib if abs(p.z - n_y) < w]
    span = (max(xs) - min(xs)) / (2 * n_r)
    check(1.6 <= span <= 2.0, f"bow spans {span:.2f} × neck diameter (1.6–2)")
    low = min(p.z for p in rib) - S["bottom"]["y"]
    check(low <= 0.25 * n_y, f"tails reach {low:.3f} above the bottom (<= {0.25 * n_y:.3f})")
    print(("ALL PASS" if ok else "SOME FAILED") + f" — {size}")
    return ok


# ---------------------------------------------------------------- screenshots


def screenshots(layout, size, objs, out_dir, refs=None):
    """Workbench renders: Solid + Studio light + Cavity, theme preview colours, guides on; plus a
    front-from-slightly-above perspective view and a close-up of the open bottom (guides off),
    each placed beside its reference (`refs` = {"ref_angle": path, "tail": path})."""
    scene = bpy.context.scene
    prev = (scene.render.engine, scene.camera, scene.render.resolution_x, scene.render.resolution_y)
    try:
        scene.render.engine = "BLENDER_WORKBENCH"
    except TypeError:
        pass
    sh = scene.display.shading
    sh.light = "STUDIO"
    # Preview colours so paper, ribbon and stems read apart; viewport-only — the export and the
    # web ignore them.
    sh.color_type = "MATERIAL"
    for name, srgb, tone in PREVIEW_COLOURS:
        bpy.data.materials[name].diffuse_color = (*[srgb_to_linear(c * tone) for c in srgb], 1.0)
    sh.show_cavity = True
    sh.cavity_type = "BOTH"
    sh.show_object_outline = True
    scene.render.resolution_x, scene.render.resolution_y = 600, 800
    cam_data = bpy.data.cameras.new("_shot_cam")
    cam = bpy.data.objects.new("_shot_cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    S = layout[size]
    height = S["backdropY"]
    mid = Vector((0, 0, height / 2))
    views = {
        "front": Vector((0, -1, 0.15)),
        "side": Vector((1, 0, 0.15)),
        "back": Vector((0, 1, 0.15)),
        "top": Vector((0, -0.05, 1)),
        "three_quarter": Vector((-0.8, -1, 0.5)),
        "ref_angle": Vector((0, -1, 0.35)),
        "neck": Vector((0, -1, 0.12)),
        "tail_front": Vector((0, -1, -0.2)),
        "tail_side": Vector((1, 0, -0.2)),
        "tail_under": Vector((0.45, -0.7, -0.85)),
    }
    guides = bpy.data.collections.get(f"_guides_{size}")
    # Only this size: the other wrap and its guides stand at the same origin.
    others = [
        c for c in bpy.data.collections
        if c.name.startswith(("wrap_", "_guides_")) and c.name not in (f"wrap_{size}", f"_guides_{size}")
    ]
    hidden = {c.name: c.hide_render for c in others}
    for c in others:
        c.hide_render = True
    paths = {}
    try:
        for name, d in views.items():
            d = d.normalized()
            target = mid
            if guides:
                guides.hide_render = name in ("ref_angle", "neck") or name.startswith("tail")
            if name == "neck":  # close-up of the neck and bow, straight on
                target = Vector((0, 0, S["neck"]["y"] * 0.85))
                cam_data.type, cam_data.ortho_scale = "ORTHO", S["neck"]["y"] * 1.9
                cam.location = target + d * 2
            elif name == "ref_angle":
                cam_data.type, cam_data.lens = "PERSP", 85
                fov = 2 * math.atan(cam_data.sensor_width / 2 / cam_data.lens)
                cam.location = mid + d * (height * 0.95 / math.tan(fov / 2))
            elif name.startswith("tail"):  # close-up of the bow and the open bottom
                target = Vector((0, 0, S["neck"]["y"] * 0.55))
                span = OPTS[size]["bow_span"] * 2 * S["neck"]["radius"]  # bow, tip to tip
                cam_data.type = "ORTHO"
                cam_data.ortho_scale = max(S["neck"]["y"] * 1.7, span * 1.35 / 0.75)
                cam.location = target + d * 2
            else:
                cam_data.type, cam_data.ortho_scale = "ORTHO", height * 1.35
                cam.location = mid + d * 2
            cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
            path = os.path.join(out_dir, f"wrap_{size}_{name}.png")
            layouts = OPTS[size].get("layouts")
            if layouts and guides and name in ("front", "three_quarter", "back", "top"):
                # One render per flower count, only its heads' guides showing, side by side.
                panels = []
                for count, names in layouts.items():
                    for ob in guides.objects:
                        ob.hide_render = not any(ob.name.endswith(f"_{n}") for n in names)
                    panel = os.path.join(out_dir, f"wrap_{size}_{name}_{count}.png")
                    scene.render.filepath = panel
                    bpy.ops.render.render(write_still=True)
                    panels.append(panel)
                for ob in guides.objects:
                    ob.hide_render = False
                montage(panels, path)
            else:
                scene.render.filepath = path
                bpy.ops.render.render(write_still=True)
            paths[name] = path
    finally:
        if guides:
            guides.hide_render = False
        for name, value in hidden.items():
            bpy.data.collections[name].hide_render = value
        bpy.data.objects.remove(cam, do_unlink=True)
        bpy.data.cameras.remove(cam_data)
        scene.render.engine, scene.camera = prev[0], prev[1]
        scene.render.resolution_x, scene.render.resolution_y = prev[2], prev[3]
    refs = dict(refs or {})
    tail_ref = refs.pop("tail", None)
    if tail_ref and os.path.exists(tail_ref):
        paths["tail_vs_ref"] = montage(
            [paths["tail_front"], paths["tail_side"], paths["tail_under"], tail_ref],
            os.path.join(out_dir, f"wrap_{size}_tail_vs_ref.png"),
        )
    for name, ref in refs.items():
        ref, crop = ref if isinstance(ref, (tuple, list)) else (ref, None)
        if ref and os.path.exists(ref):
            paths[f"{name}_vs_ref"] = side_by_side(
                paths[name], ref, os.path.join(out_dir, f"wrap_{size}_{name}_vs_ref.png"), crop
            )
    return list(paths.values())


def side_by_side(left_path, right_path, out_path, crop=None):
    """Left and right images at the same height in one PNG. `crop` = (x0, y0, x1, y1) as
    fractions of the right image, from its top-left."""
    return montage([left_path, right_path], out_path, [None, crop])


def montage(in_paths, out_path, crops=None):
    """Images at the same height, left to right, in one PNG (optional crop per image)."""
    import numpy as np

    def load(path, height, box=None):
        img = bpy.data.images.load(path, check_existing=False)
        w, h = img.size
        px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
        bpy.data.images.remove(img)
        if box:  # pixel rows run bottom-up
            x0, y0, x1, y1 = box
            px = px[round(h * (1 - y1)) : round(h * (1 - y0)), round(w * x0) : round(w * x1)]
            h, w = px.shape[:2]
        tmp = bpy.data.images.new("_scale", w, h)
        tmp.pixels[:] = px.ravel()
        tmp.scale(max(1, round(w * height / h)), height)
        w, h = tmp.size
        px = np.array(tmp.pixels[:], dtype=np.float32).reshape(h, w, 4)
        bpy.data.images.remove(tmp)
        return px[..., :3] * px[..., 3:4] + (1 - px[..., 3:4])  # transparent → white

    crops = crops or [None] * len(in_paths)
    out = np.concatenate([load(q, 800, c) for q, c in zip(in_paths, crops)], axis=1)
    h, w = out.shape[:2]
    img = bpy.data.images.new("_compare", w, h)
    img.pixels[:] = np.concatenate([out, np.ones((h, w, 1), np.float32)], axis=2).ravel()
    img.filepath_raw = out_path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return out_path


# ---------------------------------------------------------------- main


def build(size):
    layout = load_layout()
    L, o = layout[size], OPTS[size]
    mats = {name: get_mat(name) for name in MATERIALS}
    coll = fresh_collection(f"wrap_{size}")
    guides = fresh_collection(f"_guides_{size}")
    paper, sheet = build_sheet(layout, size, o, coll, mats)
    tree = bvh_of(paper)
    floor = build_floor(L, coll, mats, tree)
    stems = build_stems(layout, size, o, coll, mats, sheet)
    ribbon, bow = build_bow(layout, size, o, coll, mats, tree)
    build_guides(layout, size, guides)
    objs = [paper, floor, stems, ribbon]
    bake_ao(objs, L)
    ok = validate(layout, size, objs, paper, stems, bow)
    return objs, ok


def main():
    sizes = globals().get("BB_SIZES") or list(OPTS)
    results = {}
    for size in sizes:
        objs, ok = build(size)
        results[size] = ok
        shots = globals().get("BB_SHOTS")
        if shots:
            os.makedirs(shots, exist_ok=True)
            for p in screenshots(load_layout(), size, objs, shots, globals().get("BB_REFS")):
                print("shot", p)
    # Viewport default: one wrap showing (BB_SHOW, else the large one), no guides — so the file
    # never opens with both sizes on top of each other. Eye toggles only: export ignores them.
    show = globals().get("BB_SHOW") or ("large" if "large" in OPTS else sizes[0])
    for lc in bpy.context.view_layer.layer_collection.children:
        if lc.name.startswith("_guides_"):
            lc.hide_viewport = True
        elif lc.name.startswith("wrap_"):
            lc.hide_viewport = lc.name != f"wrap_{show}"
    if globals().get("BB_SAVE", True):
        path = os.path.join(root_dir(), "assets", "blender", "wrap.blend")
        bpy.ops.wm.save_as_mainfile(filepath=path)
        print("saved", path)
    return results


main()
