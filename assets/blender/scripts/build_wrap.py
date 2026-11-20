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
  mouth_height()  the top edge, from the layout's edge profile (V in front, M behind)
  build_sheet()   one sheet wrapped past a full turn, from the band up: neck gather, diagonal
                  creases, crumple, a flat overlap with one straight edge, fitted round the heads
  build_tail()    under the band: a slim wrapped tube, coarse 6-sided (its sharp corners carry
                  the deepest folds down from above the band), one diagonal overlap seam, a
                  slanted straight cut, open only there (rolled inner turns inside)
  build_stems()   a few thin stem ends deep in that open end
  ribbon_strip()  the one ribbon primitive (a thin flat strip along a path)
  build_bow()     band round the gather, two loops, flat knot, two short free tails, all
                  ribbon_strip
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
    ("PaperInner", hex_srgb("#d8bf9f"), 0.88),
    ("Ribbon", hex_srgb("#e9a593"), 1.0),
    ("Stems", hex_srgb("#7d8f6e"), 1.0),
)
# AO is remapped to lo..1 with a gentle curve (folds a little darker, never dirty).
AO_LO, AO_CURVE = 0.65, 1.2

# Shape of each size. Lengths are fractions of layout values, never absolute numbers.
OPTS = {
    "large": {
        "seed": 7,
        "tri_budget": 3000,
        # --- faceted style (DESIGN.md §7, M6.4): the same surfaces, cut into big uneven triangles
        "facet": True,
        "facet_keep": 0.34,  # share of the inner grid points kept (the rest become big facets)
        "facet_near_head": 0.02,  # every point this close to a head guide stays (clearance holds)
        "facet_keep_ridge": 0.75,  # …on the broad folds' ridges and the edge's corner columns
        # Ribbon: fewer, uneven segments; facets tilt by up to this × half its width.
        "ribbon_lift": {"band": 0.0, "loop": 0.22, "knot": 0.12, "tail": 0.16},
        "ribbon_stagger": 0.45,  # one edge's points shifted this share of a segment along
        # The band keeps its 24 segments (it must rest on the paper all round; the bow hides
        # most of it); the bow and tails get fewer, longer facets.
        "loop_segments": 9,
        "knot_segments": 5,
        "tail_segments": 4,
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
        "bulge_max": 0.005,  # inside of the paper at most this far off the wall; the rest are grooves
        "groove_clear": 0.012,  # the inside of the paper stays this far off every head
        "outer_crumple": 0.3,  # the overlapping outer turn's crumple, × noise (it adds to the spiral)
        "row_jitter": 0.35,  # rows wander up/down by this share of their gap
        "edge_calm": 0.85,  # crumple eases off this much at the front edge (a straight V)
        "above_rows": (0.1, 0.25, 0.42, 0.6, 0.8, 1.0),
        # --- neck gather
        "folds": 5,  # wide folds running up from the band
        "gather": 0.55,  # fold depth × neck.radius, deepest just above the band
        "gather_up": 0.5,  # folds relax into planes upward over × (mouth.radiusY − neck.y)
        "neck_squeeze": 0.88,  # radius under the band × neck.radius
        # The crumple tables are drawn for this many rows more than the sheet has (the rows of
        # the old open tail), so the approved paper above the band keeps its exact shape.
        "rng_pad_rows": 6,
        # --- the tube under the band (docs/design/refs/tail-simple-*.png, tail-open.png)
        "tail_corners": 6,  # a coarse cross-section…
        "tail_ridges": 3,  # …whose sharp corners are the deepest folds above the band, carried on
        "tail_ridge": 0.16,  # ridge corners stand out × radius (× the fold's depth)
        "tail_flat": 0.04,  # the other corners sit in × radius: nearly flat
        # Radii × the neck as you see it (the band's radius; the layout's neck.radius is the
        # paper squeezed under it): the top of the tube, this × ribbon width under the band…
        "tail_top": 0.8,
        "tail_top_at": 0.15,
        "tail_mid": 0.68,  # …barely narrower down to the bend…
        # …then tapering to the end (to this at y = bottom.y; the slanted cut stops short of
        # that on its high side, so the end measures about 0.45)
        "tail_tip": 0.36,
        "tail_bend": 0.3,  # the bend's low side × the tube's height above the bottom…
        "tail_bend_slant": 1.6,  # …on a plane this much steeper than the cut
        "tail_cut": 0.15,  # the straight end cut rises this × the tube's height across…
        "tail_tip_angle": 0.7,  # …lowest at the ridge nearest this angle (front-right)
        "tail_seam": 0.1,  # the overlap's edge stands this × neck.radius off the inner turn…
        "tail_seam_angle": 0.0,  # …on the face nearest this angle (the front)…
        "tail_seam_run": (0.05, 0.95),  # …running across it from this far along (top) to this (cut)
        # The end: rolled inner turns at these scales of its outline…
        "tail_layers": (0.8, 0.62),
        "tail_layer_step": 0.08,  # …each cut this × neck.radius further up…
        "tail_spiral": 0.6,  # …drawn in off-centre (toward the seam): they spiral in…
        "tail_hole": 0.5,  # …round a hole this scale of the outline…
        "tail_hollow": 0.2,  # …into a hollow this × the tube's height deep
        "stems": 3,  # thin stem ends deep in the hollow
        "stem_radius": 0.09,  # × neck.radius
        "stem_peek": 0.15,  # they end this × the hollow's depth above the cut
        # --- bow
        "ribbon_width": 0.16,  # × mouth.radiusX (also the height of the squeezed collar)
        "ribbon_thickness": 0.02,  # × neck.radius: very thin
        "knot_angle": 0.0,  # front
        "bow_span": 1.8,  # both loops tip to tip × neck diameter
        "loop_puff": 0.55,  # front/back strands apart × ribbon width
        "loop_up": 8,  # degrees the loop tips rise
        "knot": (0.42, 0.14),  # knot half height / depth × ribbon width: flat on the band
        "knot_width": 0.6,  # × ribbon width
        # Ribbon tails: hanging free. Their lowest point is this × the tube's height above the
        # bottom (left, right): about half way down the tube.
        "tail_end": (0.46, 0.52),
        "tail_lean": (0.7, 0.62),  # outward to the side at the top…
        "tail_curve": 2.2,  # …curving out more toward the end (lean × this at the end)
        "tail_twist": 12,  # degrees
        "tail_gap": (0.19, 0.27),  # clear of the paper surface × neck.radius (min, max)
    },
}
# Small (1–3 stems, "Little-Bouquet"): the same sheet, bow and cone as the large wrap, one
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
    "rng_pad_rows": 5,
    "neck_puff": 0.3,  # the cone barely widens above this low neck: puff it out over the band
    "fit": 0.03,
    "groove_clear": 0.015,  # fewer columns: wider facets cut deeper between vertices
    "tail_ridges": 2,
    "stems": 2,
    "tail_gap": (0.24, 0.34),  # the same 5–8 mm off the paper round this slimmer neck
    "band_segments": 24,
    "loop_segments": 8,
    "knot_segments": 5,
    "tail_segments": 4,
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


# ---------------------------------------------------------------- paper


def build_sheet(layout, size, o, coll, mats):
    """One paper sheet wrapped a little more than one turn, solidified, from the middle of the
    band up (under the band the paper is build_tail's cone; the band hides the join).

    Rows (bottom → top): two collar rows the band squeezes, then rows from the collar to the top
    edge — the layout's mouth edge (mouth_height), each of its corners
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

    y_hi = n_y + w / 2  # top edge of the band
    af = o["gather"] * n_r
    dec_up = o["gather_up"] * (rad_y - n_y)

    def from_band(y):
        """(distance above the band, how fast its folds relax there); 0 under the band."""
        return (y - y_hi, dec_up) if y > y_hi else (0.0, 1.0)

    rows = [("collar", n_y), ("collar", y_hi)]
    rows += [("s", s) for s in o["above_rows"]]
    R = len(rows)
    pad = o["rng_pad_rows"]  # see OPTS: table row j + pad is sheet row j
    s_list = [0.0] + list(o["above_rows"])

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
        return tab, list(zip(ridges, depths))

    broad_tab, broad_ridges = accordion(o["folds"], 0.45)  # 4–6 wide folds running up from the band
    fine_tab, _ = accordion(2 * o["folds"], 0.3)  # tighter wrinkles right at the band
    crease_tab = [0.0] * C
    for c in rng_crease.sample(range(C), o["creases"]):
        crease_tab[c] = rng_crease.uniform(0.4, 1.0)
    jit = [[rng_jit.random() for _ in range(R + pad)][pad:] for _ in range(C)]
    jit_y = [[rng_jit.uniform(-1, 1) for _ in range(R + pad)][pad:] for _ in range(C)]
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
            if kind == "collar":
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
            up, dec = from_band(y)
            far = math.exp(-up / dec)  # the broad folds relax into planes away from the band
            near = math.exp(-up / (0.35 * dec))  # the tight wrinkles only right at it
            # Relief off the smooth wall (folds + crumple); placed in the pass below.
            d = 0.0
            # Under the band the paper is pressed smooth (the folds start at its edges), so the
            # ribbon lies on it all the way round and never sinks into a fold.
            if kind != "collar":
                d += af * (broad_tab[c] * far + 0.5 * fine_tab[c] * near)
            if kind == "s":
                fade = min(1.0, s / 0.15) * (1 - 0.5 * max(0.0, (s - 0.85) / 0.15))
                cw = free * calm(a, s)
                # Centre the crumple on the wall (not at the front: the front head leans out).
                d -= o["fit"] * local * fade * (1 - max(0.0, math.cos(a)) ** 2)
                d += o["crease"] * local * crease_tab[c] * fade * cw
                d += o["noise"] * local * bumps(a, s) * cw
                d += o["jitter"] * local * jit[c][j] * cw
            inner[i][j] = (a, y, r, d, r - thick - local)  # last: the inside's offset, no relief

    # The inside of the paper stands at most `bulge_max` off the layout wall (its gap, the roll's
    # spiral and the relief together): each row drops by its highest point less bulge_max, so the
    # rest of the folds and crumple become grooves into the wall. The inside
    # of the paper keeps `groove_clear` off every head: a groove stops short of it, and where a head
    # leans past the wall (the front row) the paper stands out round it instead (a radial step of
    # δ moves a point at most δ closer to a head, so the clearance holds).
    heads = [(c, rad) for _, c, rad in head_spheres(layout, size)]
    for j, (kind, _) in enumerate(rows):
        top = max(q[3] + q[4] for q in (inner[i][j] for i in range(C + 1)))
        drop = max(0.0, top - o["bulge_max"]) if kind == "s" else 0.0  # the band sets the collar
        for i in range(C + 1):
            a, y, r, d, _ = inner[i][j]
            face = polar(a, r - thick, y)  # the inside of the paper, before the relief
            room = min((face - c).length - rad for c, rad in heads) - o["groove_clear"]
            inner[i][j] = (a, y, r + max(d - drop, -room))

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
                r += o["outer_crumple"] * o["noise"] * wall(y, a) * bumps(a, s) * calm(a, s)
            col.append((a, y, r))
        outer.append(col)

    cols = inner + outer
    if o.get("facet"):
        ridge_cols = {p for p, _ in broad_ridges}
        verts, faces = facet_sheet(cols, set(marks), ridge_cols, C, o, heads)
    else:
        verts, faces, grid = [], [], []
        for col in cols:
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
    # Where the folds above the band stand out: (angle at the band, depth 0..1).
    ridges = [(start + p * step, d) for p, d in broad_ridges]
    # The band rests on the collar: its outer radius sets how wide the cone must start.
    collar = max(v.co.xy.length for v in paper.data.vertices if v.co.z <= y_hi + 1e-6)
    verts, faces, fmats, inside, hole = build_tail(L, o, ridges, collar)
    new = add_to_mesh(paper, verts, faces, fmats)
    interior = {f for f, flag in zip(new, inside) if flag}
    return paper, {"w": w, "interior": interior, "hole": hole}


def facet_sheet(cols, corner_cols, ridge_cols, C, o, heads):
    """The faceted style (DESIGN.md §7) for a sheet built as a grid of columns × rows: keep a
    seeded, uneven subset of the grid's points — the whole outline (the band's rows and the first
    row over it, the sheet's two free edges, the top edge and, across the front, the row under
    it), every point near a head (a long face
    would cut its clearance), most points on the broad folds' ridges, about `facet_keep` of the
    rest — and triangulate them inside the outline (constrained Delaunay in the unrolled sheet:
    angle × a typical radius across, height up), so no face cuts across the dip of the front V.
    Every kept point is a point of the approved surface, so the silhouette, the mouth edge and the
    tail stay; only the faces change, from a grid of quads to big triangles of different sizes
    and angles."""
    from mathutils.geometry import delaunay_2d_cdt

    rng = random.Random(o["seed"] * 10 + 7)
    N, R = len(cols), len(cols[0])
    r_typ = sum(r for col in cols for _, _, r in col) / (N * R)
    pts, flat, at = [], [], {}
    for i, col in enumerate(cols):
        c = i % C
        for j, (a, y, r) in enumerate(col):
            p = polar(a, r, y)
            outline = i in (0, N - 1) or j <= 2 or j == R - 1
            # Under the front V the row below the edge stays too, so its arms read straight.
            outline = outline or (j == R - 2 and math.cos(a) > 0)
            if outline or any((p - h).length - rad < o["facet_near_head"] for h, rad in heads):
                keep = True
            elif c in ridge_cols or c in corner_cols:
                keep = rng.random() < o["facet_keep_ridge"]
            else:
                keep = rng.random() < o["facet_keep"]
            if keep:
                at[i, j] = len(pts)
                pts.append(p)
                flat.append(Vector((a * r_typ, y)))  # columns lean: use the real angle
    ring = (
        [at[i, 0] for i in range(N)]
        + [at[N - 1, j] for j in range(1, R)]
        + [at[i, R - 1] for i in range(N - 2, -1, -1)]
        + [at[0, j] for j in range(R - 2, 0, -1)]
    )
    _, _, out_faces, orig_verts, _, _ = delaunay_2d_cdt(flat, [], [ring], 1, 1e-9)
    index = [ov[0] for ov in orig_verts]
    faces = []
    for f in out_faces:
        tri = [index[k] for k in f]
        q = [flat[k] for k in tri]
        area = (q[1] - q[0]).cross(q[2] - q[0])
        faces.append(tuple(tri if area > 0 else reversed(tri)))
    return pts, faces


def add_to_mesh(obj, verts, faces, mats=None):
    """Append a part (layout space) to obj's mesh, each face wound as given (counter-clockwise
    seen from outside) with its material index (`mats`, default 0). Returns the new faces'
    indices in the mesh."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    first = len(bm.faces)
    vs = [bm.verts.new(to_bl(v)) for v in verts]
    for k, f in enumerate(faces):
        face = bm.faces.new([vs[i] for i in f])
        face.material_index = mats[k] if mats else 0
        face.smooth = False
    bm.to_mesh(obj.data)
    bm.free()
    return range(first, first + len(faces))


def build_tail(L, o, ridges, collar):
    """The paper under the band (tail-simple-*.png, tail-open.png): a slim wrapped tube, closed
    at the sides, its bottom end cut by one slanted plane and open only there.

    Cross-section: one coarse polygon (`tail_corners`), only scaled from ring to ring, so the
    sides are wide flat planes. Its sharp corners sit at the angles of the deepest folds above
    the band (`tail_ridges`), which so run on down in line. Rings (bottom → top): the cut; a bend
    on a slanted plane (`tail_bend`: above it the tube barely narrows, below it the end tapers
    to `tail_tip`); the top of the tube right under the band (`tail_top`, a little narrower than
    the band); then, hidden under the band, round.
    One overlap seam (`tail_seam`): the paper spirals out by a step from one side of the seam
    round to the other, so the outer sheet's edge lies on the inner sheet as one diagonal ridge
    across a face, from under the band (near one corner) to the cut (near the next).

    The end, on the cut plane: the tube's wall (a flat rim, the paper's cut edge), the rolled
    inner turns (`tail_layers`) and a hole into a hollow with a level opening (see below).
    Lowest corner of the cut at y = bottom.y (the origin).

    Returns (verts, faces, material per face, interior face flags, hole) — interior = surfaces
    inside the open end (the walls of the hollow and the inner turns), which only a view from
    below may show; hole = what build_stems needs."""
    n_y, n_r = L["neck"]["y"], L["neck"]["radius"]
    w = ribbon_width(L, o)
    y_lo, bottom_y = n_y - w / 2, L["bottom"]["y"]
    h = y_lo - bottom_y
    thick = o["thickness"] * n_r

    # Cross-section: (angle, radius factor), sorted round the bouquet. Corners evenly spaced (a
    # near-regular, convex polygon), turned so the deepest folds above the band fall on corners;
    # each of those corners then moves onto its fold (at most a third of the spacing) and stands
    # out as a ridge. The rest stay nearly flat.
    n = o["tail_corners"]
    spacing = TAU / n
    deep = sorted(ridges, key=lambda q: -q[1])[: o["tail_ridges"]]

    def miss(t0):
        return sum(min(abs(wrap_angle(a - t0 - k * spacing)) for k in range(n)) ** 2 for a, _ in deep)

    t0 = min((spacing * i / 90 for i in range(90)), key=miss)
    corners = [[wrap_angle(t0 + k * spacing), 1 - o["tail_flat"]] for k in range(n)]
    for a, d in deep:
        k = min(range(n), key=lambda k: abs(wrap_angle(a - corners[k][0])))
        shift = max(-spacing / 3, min(spacing / 3, wrap_angle(a - corners[k][0])))
        corners[k] = [wrap_angle(corners[k][0] + shift), 1 + o["tail_ridge"] * d]
    corners = sorted(tuple(c) for c in corners)
    unit = [polar(a, f, 0) for a, f in corners]
    N = len(corners)

    def ring(y, s, round_=False):
        """The cross-section at height y, scaled by s (round_: corners all at s, no ridges)."""
        return [Vector((d.x * k, y, d.z * k)) for d in unit for k in [s / (d.length if round_ else 1)]]

    def mean_radius():
        """Mean distance of the unit polygon's outline from the axis (corners and flat sides)."""
        pts = ring(0.0, 1.0)
        out = []
        for p, q in zip(pts, pts[1:] + pts[:1]):
            out += [(p + (q - p) * f).length for f in (0.0, 0.25, 0.5, 0.75)]
        return sum(out) / len(out)

    mr = mean_radius()
    # The band's outer radius (band_r in build_bow: collar + gap + thickness, polygon chord).
    band = collar / math.cos(math.pi / o.get("band_segments", 24)) + 0.05 * n_r
    r_under = 0.97 * collar  # under the band the tube is round and inside the collar
    # Right under the band the tube is already a little narrower than it (the band sits on the
    # gathered top, tail-simple-2..4).
    r_puff = o["tail_top"] * band / mr
    r_mid = o["tail_mid"] * band / mr
    r_tip = o["tail_tip"] * band / mr
    y_puff = y_lo - o["tail_top_at"] * w
    puff = ring(y_puff, r_puff)

    # Slanted planes, rising away from the lowest corner (the ridge nearest tail_tip_angle).
    k_low = min(
        (k for k in range(N) if corners[k][1] > 1),
        key=lambda k: abs(wrap_angle(corners[k][0] - o["tail_tip_angle"])),
    )
    u = Vector((unit[k_low].x, 0, unit[k_low].z)).normalized()

    def plane(through, slope):
        return lambda p: through.y + slope * (through.dot(u) - Vector((p.x, 0, p.z)).dot(u))

    def meet(tops, bots, plane_y):
        """Where each line from tops[k] to bots[k] crosses the plane."""
        out = []
        for m, b in zip(tops, bots):
            f0, f1 = m.y - plane_y(m), b.y - plane_y(b)
            t = f0 / (f0 - f1)
            assert 0 < t <= 1 + 1e-9, "the slanted planes cross: lower tail_cut / tail_bend"
            out.append(m + (b - m) * t)
        return out

    # The cut: through the tip ring's low corner; its far side `tail_cut` × h higher.
    tip = ring(bottom_y, r_tip)
    across = max((tip[k_low] - b).dot(u) for b in tip)
    slope = o["tail_cut"] * h / across
    cut_y = plane(tip[k_low], slope)
    # The bend: the tube runs straight from the bulge down toward radius r_mid at
    # y = bottom + tail_bend × h, and bends on a plane through there, slanting the same way as the
    # cut but steeper (a crease pinched toward the tip, never a horizontal line).
    y_b = bottom_y + o["tail_bend"] * h
    r_v = r_puff + (r_mid - r_puff) * (y_puff - bottom_y) / (y_puff - y_b)
    virt = ring(bottom_y, r_v)
    anchor = puff[k_low] + (virt[k_low] - puff[k_low]) * (y_puff - y_b) / (y_puff - bottom_y)
    bend = meet(puff, virt, plane(anchor, slope * o["tail_bend_slant"]))
    bottom = meet(bend, tip, cut_y)

    # The seam: on the face (ks, ks + 1) whose middle is nearest tail_seam_angle.
    def mid_angle(k):
        a0, a1 = corners[k][0], corners[(k + 1) % N][0]
        return wrap_angle(a0 + wrap_angle(a1 - a0) / 2)

    ks = min(range(N), key=lambda k: abs(wrap_angle(mid_angle(k) - o["tail_seam_angle"])))
    step = o["tail_seam"] * n_r
    f_top, f_bot = o["tail_seam_run"]

    def with_seam(rg, f, k_step):
        """rg with the seam's two points on face ks, `f` of the way along it: the outer sheet's
        edge (high) and the inner turn under it (low). Round from low to high the paper spirals
        out by k_step."""
        p = rg[ks] + (rg[(ks + 1) % N] - rg[ks]) * f
        th = math.atan2(p.x, p.z)

        def lift(q, frac):
            return q + Vector((q.x, 0, q.z)).normalized() * k_step * frac

        out = []
        for k, q in enumerate(rg):
            out.append(lift(q, ((math.atan2(q.x, q.z) - th) % TAU) / TAU))
            if k == ks:
                out += [lift(p, 1.0), p.copy()]
        return out

    def face_y(rg):
        return (rg[ks].y + rg[(ks + 1) % N].y) / 2

    yb, yp = face_y(bottom), face_y(puff)

    def run(rg):
        return f_bot + (f_top - f_bot) * (face_y(rg) - yb) / (yp - yb)

    rings = [  # bottom → top
        with_seam(bottom, f_bot, step),
        with_seam(bend, run(bend), step),
        with_seam(puff, f_top, step),
        with_seam(ring(y_lo + 0.1 * w, r_under, round_=True), f_top, 0.3 * step),
        with_seam(ring(n_y, r_under * 0.97, round_=True), f_top, 0.3 * step),
    ]
    M = N + 2
    verts = [p for rg in rings for p in rg]
    faces, mats, inside = [], [], []

    def add(face, mat, interior):
        faces.append(tuple(face))
        mats.append(mat)
        inside.append(interior)

    def strip(lo, hi, closed, mat, interior, outward=True):
        """Quads between two index rows (lo below hi), facing out (or in, toward the axis)."""
        for k in range(len(lo) if closed else len(lo) - 1):
            k1 = (k + 1) % len(lo)
            q = (lo[k], lo[k1], hi[k1], hi[k])
            add(q if outward else q[::-1], mat, interior)

    rows = [list(range(j * M, (j + 1) * M)) for j in range(len(rings))]
    for j in range(len(rings) - 1):  # the tube's outside (the top stays open inside the sheet)
        strip(rows[j], rows[j + 1], True, 0, False)

    # The end. On the cut plane: the wall's cut edge (a flat rim), then the rolled inner turns,
    # each cut a step further up (`tail_layer_step`) so their edges show as lines, drawn in
    # toward a centre that slides toward the seam turn by turn, so they spiral in (close on one
    # side, wider apart on the other). In the middle a hole whose opening is level, a little
    # above the highest point of its outline: under the opening a shallow dimple (its sides are
    # more cut paper), over it the hollow (`tail_hollow` deep) with the stem ends. A level
    # opening never faces sideways, so from level or above no ray gets into the hollow, however
    # the cut slants.
    c = sum(bottom, Vector()) / N
    r_end = sum(Vector((p.x - c.x, 0, p.z - c.z)).length for p in bottom) / N
    depth = o["tail_hollow"] * h
    normal = Vector((slope * u.x, 1, slope * u.z)).normalized()  # the cut plane's, into the tube
    lip = o["tail_layer_step"] * n_r
    seam_p = verts[rows[0][ks + 1]]
    toward_seam = seam_p - c  # in the cut plane

    def new_row(points):
        verts.extend(points)
        return list(range(len(verts) - len(points), len(verts)))

    def outline(s):
        """The end's outline drawn in to scale s round a centre moved toward the seam."""
        cc = c + toward_seam * (1 - s) * o["tail_spiral"]
        return [cc + (verts[k] - cc) * s for k in rows[0]]

    prev = new_row([c + (verts[k] - c) * (1 - 1.5 * thick / r_end) for k in rows[0]])
    strip(rows[0], prev, True, 0, False, outward=False)  # the wall's cut edge, facing down
    scales = list(o["tail_layers"]) + [o["tail_hole"]]
    for m, s in enumerate(scales):
        ring_s = outline(s)
        at = new_row([p + normal * lip * m for p in ring_s])
        strip(prev, at, True, 0, False, outward=False)  # a turn's cut edge, facing down
        if m < len(scales) - 1:
            prev = new_row([p + normal * lip * (m + 1) for p in ring_s])
            strip(at, prev, True, 0, False, outward=False)  # the step up to the next turn
        else:
            prev = at
    y_open = max(verts[k].y for k in prev) + 0.03 * depth
    opening = new_row([Vector((verts[k].x, y_open, verts[k].z)) for k in prev])
    strip(prev, opening, True, 1, False, outward=False)  # the dimple's side: cut paper
    top = new_row([verts[k] + Vector((0, depth, 0)) for k in opening])
    strip(opening, top, True, 1, True, outward=False)  # the hollow's wall…
    add(top[::-1], 1, True)  # …and its floor, facing down
    hole_c = sum((verts[k] for k in opening), Vector()) / len(opening)
    hole_r = min(Vector((verts[k].x - hole_c.x, 0, verts[k].z - hole_c.z)).length for k in opening)
    hole = {"c": hole_c, "r": hole_r, "depth": depth, "y_open": y_open, "bottom": bottom}
    return verts, faces, mats, inside, hole


def build_stems(L, o, coll, mats, hole):
    """A few thin six-sided stem ends deep in the tube's open end (tail-open.png): they end
    `stem_peek` of the hollow's depth above its level opening and run on up out of sight; seen
    only from below."""
    rng = random.Random(o["seed"] + 2)
    n_r = L["neck"]["radius"]
    sr = o["stem_radius"] * n_r
    c, depth = hole["c"], hole["depth"]
    room = max(0.0, hole["r"] - 1.2 * sr)
    k = o["stems"]
    verts, faces = [], []
    for i in range(k):
        a = TAU * i / k + 0.5 + rng.uniform(-0.3, 0.3)
        p = c + polar(a, room * (0.95 if k > 1 else 0.3), 0)
        low = Vector((p.x, hole["y_open"] + depth * o["stem_peek"] * rng.uniform(0.85, 1.15), p.z))
        top = Vector((p.x * 0.7, low.y + 2 * depth, p.z * 0.7))  # leaning in toward the neck
        axis = (top - low).normalized()
        side = axis.cross(Vector((0, 0, 1))).normalized()
        fwd = axis.cross(side)
        spin = rng.uniform(0, TAU)
        base = len(verts)
        for end, slant in ((low, 1.0), (top, 0.0)):
            for m in range(6):
                t = spin + TAU * m / 6
                off = side * math.cos(t) * sr + fwd * math.sin(t) * sr
                verts.append(end + off + axis * 0.6 * sr * math.cos(t) * slant)  # cut aslant
        for m in range(6):
            q0, q1 = base + m, base + (m + 1) % 6
            faces.append((q0, q1, q1 + 6, q0 + 6))
        faces.append(tuple(base + m for m in reversed(range(6))))
        faces.append(tuple(base + 6 + m for m in range(6)))
    obj = mesh_object(f"{coll.name}_stems", coll, verts, faces, [mats["Stems"]])
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)  # closed prisms: reliable
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def build_floor(L, coll, mats, tree):
    """PaperInner floor under the bottom of the front V (so it never shows above the edge): you
    never look down the sheet to the band."""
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


# ---------------------------------------------------------------- ribbon


def ribbon_strip(verts, faces, path, width, twist=0.0, side=None, closed=False, facet=None):
    """The one ribbon primitive: a flat strip along `path` (layout points). Every part of the
    bow (band, loops, knot, tails) is made with it and solidified very thin, so it is all the same
    ribbon. Across the strip lies `side` (default up; a vector or one per point), kept square to
    the path, then turned round the path by `twist` (total radians from start to end, or a
    function of 0..1). `width` is a number or a function of 0..1. Returns each row's
    (left, right) vertex indices.

    `facet` = (rng, lift, stagger): the faceted style (DESIGN.md §7) — the right edge's inner
    points slide up to `stagger` of a segment along, each point tilts off the ribbon's plane by up
    to `lift` × half its width, and every segment splits into two triangles, the diagonal turning
    each time: big uneven triangles instead of a band of quads. Open strips keep square ends."""
    n = len(path)
    rows, normals = [], []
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
        normals.append((t.cross(sv).normalized(), hw))
    if not facet:
        for k in range(n if closed else n - 1):
            (a0, a1), (b0, b1) = rows[k], rows[(k + 1) % n]
            faces.append((a0, b0, b1, a1))
        return rows
    rng, lift, stagger = facet
    right = [verts[r] for _, r in rows]
    for k, (_, r) in enumerate(rows):
        if closed or 0 < k < n - 1:
            verts[r] = right[k].lerp(right[(k + 1) % n], stagger * rng.uniform(0.6, 1.0))
    for k, (left, r) in enumerate(rows):
        nrm, hw = normals[k]
        for v in (left, r):
            verts[v] = verts[v] + nrm * hw * lift * rng.uniform(-1, 1)
    for k in range(n if closed else n - 1):
        (a0, a1), (b0, b1) = rows[k], rows[(k + 1) % n]
        if k % 2 == 0:
            faces.extend([(a0, b0, b1), (a0, b1, a1)])
        else:
            faces.extend([(a0, b0, a1), (b0, b1, a1)])
    return rows


def build_bow(layout, size, o, coll, mats, tree):
    """The bow of bouquet4.png, all one thin ribbon (ribbon_strip): one closed flat band round
    the squeezed neck; at `knot_angle` two loops spread left and right with their broad face to
    the front, a short flat knot wrapped round the middle, and two short tails from under the
    knot hanging free of the paper cone, bending out to the sides, ends cut diagonally."""
    L = layout[size]
    n_y, n_r = L["neck"]["y"], L["neck"]["radius"]
    w = ribbon_width(L, o)
    thick = o["ribbon_thickness"] * n_r
    gap = 0.02 * n_r + thick / 2
    up = Vector((0, 1, 0))
    verts, faces = [], []
    rng_bow = random.Random(o["seed"] * 10 + 8)

    def facet(part):
        """ribbon_strip's facet argument for one part of the bow (None: the old smooth strips)."""
        if not o.get("facet"):
            return None
        return (rng_bow, o["ribbon_lift"][part], o["ribbon_stagger"])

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
    ribbon_strip(verts, faces, path, w, side=up, closed=True, facet=facet("band"))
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
        ribbon_strip(verts, faces, path, loop_w, side=up, facet=facet("loop"))

    # Knot: a short piece over the middle of the bow, from the top of the band, round the front of
    # the loops, to the bottom of the band — its ends lie flat on the band, so from the side it is
    # a low bump on the band, never a ring standing off it.
    nk = o.get("knot_segments", 8)
    on_band = band_out + thick / 2
    path = []
    for k in range(nk + 1):
        phi = math.pi * k / nk  # 0 = top, pi/2 = front, pi = bottom
        out = on_band + (centre.dot(n0) - on_band + kz + thick) * math.sin(phi)
        path.append(polar(ka, out, n_y + (ky + 0.5 * thick) * math.cos(phi)))
    ribbon_strip(verts, faces, path, o["knot_width"] * w, side=t0, facet=facet("knot"))
    # Inside the knot the loops are gathered tight: a closed block between the band and the
    # knot, so from the side the knot is solid (no hole under it).
    hw, hy = 0.5 * o["knot_width"] * w - thick, ky
    r0, r1 = on_band, centre.dot(n0) + kz
    base = len(verts)
    for r, dy, dt in [(r, dy, dt) for r in (r0, r1) for dy in (-hy, hy) for dt in (-hw, hw)]:
        verts.append(n0 * r + up * (n_y + dy) + t0 * dt)
    # corners: index = 4·(front) + 2·(top) + (right)
    for q in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
        faces.append(tuple(base + k for k in reversed(q)))  # wound outward

    # Tails: from under the knot, short, hanging free of the cone — `tail_gap` off its surface —
    # and curving out to the sides; a little twist, ends cut diagonally.
    start = centre - up * ky
    y_lo, bottom_y = n_y - w / 2, L["bottom"]["y"]
    g_min, g_max = (g * n_r for g in o["tail_gap"])
    tail_rows = []

    def ramp_at(y):
        """0 at the knot, 1 from just under the band down: how free a tail hangs at height y."""
        return min(1.0, max(0.0, (start.y - y) / (start.y - y_lo + 0.3 * w)))

    for k_side, side in enumerate((-1, 1)):
        lean, curve = o["tail_lean"][k_side], o["tail_curve"]
        end_y = bottom_y + o["tail_end"][k_side] * (y_lo - bottom_y) + 0.3 * w
        drop = start.y - end_y
        segs = o.get("tail_segments", 7)
        path = []
        for k in range(segs + 1):
            u = k / segs
            # Sideways lean grows from `lean` to lean × curve: the tail bends outward.
            out = drop * lean * (u + (curve - 1) * u * u / 2)
            p = start - up * drop * u + t0 * side * out
            a, rxz = math.atan2(p.x, p.z), math.hypot(p.x, p.z)
            surface = outer_max(tree, a, p.y, spread=0.12)
            ramp = ramp_at(p.y)
            # The centre line hangs in the middle of the range (the edge the twist turns in is
            # pushed clear below).
            r = min(max(rxz, surface + gap + g_min * ramp), surface + gap + g_min)
            path.append(Vector((math.sin(a) * r, p.y, math.cos(a) * r)))
        twist = math.radians(o["tail_twist"]) * side
        # Across each row lies the cone's tangent where that row hangs, so the ribbon faces the
        # paper square on as it swings round, then the twist turns it a little.
        across = [tangent(math.atan2(q.x, q.z)) for q in path]
        rows = ribbon_strip(verts, faces, path, w, twist=twist, side=across, facet=facet("tail"))
        # Diagonal cut: one corner of the last row up the tail, the other down.
        (left, right), d = rows[-1], (path[-1] - path[-2]).normalized() * 0.3 * w * side
        verts[left], verts[right] = verts[left] - d, verts[right] + d
        tail_rows += [(rows[k], ramp_at(path[k].y)) for k in range(len(rows))]
    # The twist turns one edge of each tail toward the paper: keep that edge clear too.
    for (left, right), _ in tail_rows:
        for k in (left, right):
            v = verts[k]
            a, rxz = math.atan2(v.x, v.z), math.hypot(v.x, v.z)
            need = outer_max(tree, a, v.y, spread=0.12) + thick / 2 + g_min * ramp_at(v.y)
            if v.y < y_lo and rxz < need:
                verts[k] = Vector((v.x * need / rxz, v.y, v.z * need / rxz))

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
    # The tails' centre lines, where they hang free (validate measures their gap).
    centres = [(verts[a] + verts[b]) / 2 for (a, b), ramp in tail_rows if ramp >= 1]
    ribbon = mesh_object(f"{coll.name}_ribbon", coll, verts, faces, [mats["Ribbon"]])
    solidify_and_apply(ribbon, thick, 0.0)  # very thin, so the backs of loops/tails are solid
    return ribbon, {"band": band, "thick": thick, "w": w, "obj": ribbon, "tail_centres": centres}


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


def validate(layout, size, objs, paper, bow, sheet, stems):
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
        lo, hi = sorted((e["front"]["angle"], side_a))
        # The arm's end: the profile point nearest the side that is still in front of it (the bin
        # at ±90° may hold a point just past it, already on the steep rise to the back).
        sd = max((q for q in prof if lo <= q[1] <= hi), key=lambda q: abs(q[1]))
        x0, y0, x1, y1 = v[3], v[0], sd[3], sd[0]
        span = math.hypot(x1 - x0, y1 - y0)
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
        if size == "large" and name == "slot1" and bare > F["leafZone"] and abs(math.atan2(base[0], base[2])) < math.pi / 2:
            # The crown of the dome (layout M6.4): it rises over the front V, its stem running
            # behind the bottom head (slot5, or the greenery of an empty slot5) — as in
            # bouquet-layout.test.ts.
            d = vec(S["heads"][name]["stemDirection"])
            c5 = dict((n, c) for n, c, _ in head_spheres(layout, size))["slot5"]
            v_low = edge_at(0.0)[0] + 0.01
            hidden = True
            for k in range(61):
                t = k / 60 * F["stemLength"]
                p = [base[i] - d[i] * (F["stemLength"] - t) for i in range(3)]
                if p[1] <= v_low:
                    continue
                hidden &= p[2] < c5[2] and abs(p[0] - c5[0]) < R and abs(p[1] - c5[1]) < R
            check(hidden, f"{name}: crown over the front V, its stem behind slot5's head")
        else:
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

    # The tube under the band: slim (long for its width), narrow at the end; its open end shows
    # only from below — from level or above, no ray reaches the hollow, the inner turns or the
    # stems.
    n_y, w, thick = S["neck"]["y"], bow["w"], bow["thick"]
    n_r = S["neck"]["radius"]
    bottom_y = S["bottom"]["y"]
    y_lo = n_y - w / 2
    tail_h = y_lo - bottom_y
    band_r = sum(r for _, r in bow["band"]) / len(bow["band"])
    end = sheet["hole"]["bottom"]
    tip = sum(math.hypot(p.x, p.z) for p in end) / len(end) / band_r
    check(0.38 <= tip <= 0.52, f"tube narrows to {tip:.2f} × the band's radius at the end (0.38–0.52)")
    y_mid = bottom_y + tail_h / 2
    width = 2 * sum(outer_max(tree, a * TAU / 16, y_mid) for a in range(16)) / 16
    slim = (n_y - bottom_y) / width
    check(
        1.8 <= slim <= 3.2,
        f"tube under the bow {slim:.2f} × as long as it is wide at mid height (1.8–3.2)",
    )
    stree = bvh_of(stems)
    seen, rays = 0, 0
    for az in range(16):
        a = az * TAU / 16
        for el in (0.0, math.radians(10)):
            v = Vector((math.sin(a) * math.cos(el), -math.cos(a) * math.cos(el), math.sin(el)))
            right = Vector((math.cos(a), math.sin(a), 0))
            for gx in range(-8, 9):
                for gz in range(13):
                    q = right * (gx / 8 * 1.2 * band_r) + Vector((0, 0, bottom_y + gz / 12 * tail_h))
                    hp = tree.ray_cast(q + v, -v, 2.0)
                    hs = stree.ray_cast(q + v, -v, 2.0)
                    rays += 1
                    if hs[0] is not None and (hp[0] is None or hs[3] < hp[3]):
                        seen += 1
                    elif hp[0] is not None and hp[2] in sheet["interior"]:
                        seen += 1
    check(seen == 0, f"open end hidden from level and above ({seen} of {rays} rays reach inside)")

    # The band squeezes the gather: it rests on the paper, which bulges past it above.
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
    dn = sum(x / b for x, b in zip(below, band_outer)) / len(below)
    # Under the band the tube is a little narrower than it (tail-simple-2..4).
    check(
        up_share >= 0.75 and 0.7 <= dn < 1,
        f"paper bulges past the band above ({up_share:.0%} of the way round); the tube under it "
        f"is {dn:.2f} × as wide",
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
    # Bow: the loops span 1.6–2 × the neck diameter; the tails are short (end in the lower half
    # of the cone at most half way down) and hang free of the paper.
    rib = [bow["obj"].matrix_world @ v.co for v in bow["obj"].data.vertices]
    xs = [p.x for p in rib if abs(p.z - n_y) < w]
    span = (max(xs) - min(xs)) / (2 * n_r)
    check(1.6 <= span <= 2.0, f"bow spans {span:.2f} × neck diameter (1.6–2)")
    low = (min(p.z for p in rib) - bottom_y) / tail_h
    check(0.38 <= low <= 0.62, f"tails end {low:.2f} × the tube's height above the bottom (0.38–0.62)")
    def gap_mm(p):  # p in Blender space
        return (math.hypot(p.x, p.y) - outer_max(tree, math.atan2(p.x, -p.y), p.z, spread=0.12)) * 1000

    edges = sorted(gap_mm(p) for p in rib if p.z < y_lo - 0.3 * w)
    centre = sorted(gap_mm(to_bl(q)) for q in bow["tail_centres"])
    g_min, g_max = (g * n_r * 1000 for g in OPTS[size]["tail_gap"])
    # A flat ribbon across a narrow cone: its outer edges stand off more than its centre line,
    # so the range is checked on the centre line (median) and the nearest edge.
    mid = centre[len(centre) // 2]
    check(
        edges[0] >= 0.9 * g_min and g_min <= mid <= g_max,
        f"tails hang free: centre line {centre[0]:.1f}–{centre[-1]:.1f} mm off the paper, median "
        f"{mid:.1f} (want {g_min:.1f}–{g_max:.1f}); nearest edge {edges[0]:.1f} mm",
    )
    print(("ALL PASS" if ok else "SOME FAILED") + f" — {size}")
    return ok


# ---------------------------------------------------------------- screenshots


def screenshots(layout, size, objs, out_dir, refs=None):
    """Workbench renders: Solid + Studio light + Cavity, theme preview colours, guides on; plus a
    front-from-slightly-above perspective view and close-ups of the cone under the bow (guides
    off), each placed beside its reference (`refs` = {"ref_angle": path, "tail": [paths]}).
    BB_VIEWS (a list of view names) renders only those."""
    scene = bpy.context.scene
    prev = (scene.render.engine, scene.camera, scene.render.resolution_x, scene.render.resolution_y)
    try:
        scene.render.engine = "BLENDER_WORKBENCH"
    except TypeError:
        pass
    sh = scene.display.shading
    sh.light = "STUDIO"
    # Preview colours so paper and ribbon read apart; viewport-only — the export and the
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
        "tail_under": Vector((0.2, -0.6, -1)),
    }
    # From below on the side the slanted cut faces (away from its lowest corner), the way you
    # look up into the open end (tail-open.png).
    a = OPTS[size]["tail_tip_angle"] + math.pi
    views["tail_under"] = Vector((0.6 * math.sin(a), -0.6 * math.cos(a), -1))
    only = globals().get("BB_VIEWS")
    if only:
        views = {k: v for k, v in views.items() if k in only}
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
            elif name.startswith("tail"):  # close-up of the bow and the cone under it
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
    tail_refs = refs.pop("tail", None) or []
    tail_refs = [q for q in ([tail_refs] if isinstance(tail_refs, str) else tail_refs) if os.path.exists(q)]
    tail_views = [paths[k] for k in ("tail_front", "tail_side", "tail_under") if k in paths]
    if tail_refs and tail_views:
        paths["tail_vs_ref"] = montage(
            tail_views + tail_refs, os.path.join(out_dir, f"wrap_{size}_tail_vs_ref.png")
        )
    for name, ref in refs.items():
        if name not in paths:
            continue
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
    ribbon, bow = build_bow(layout, size, o, coll, mats, tree)
    stems = build_stems(L, o, coll, mats, sheet["hole"])
    build_guides(layout, size, guides)
    objs = [paper, floor, ribbon, stems]
    bake_ao(objs, L)
    ok = validate(layout, size, objs, paper, bow, sheet, stems)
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
