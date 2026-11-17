"""Low-poly flower models for the bouquet builder (docs/SPEC.md §7). M6.3: the tulip bud.

Run inside Blender (the MCP's execute-code tool, or `blender -b --python`):

    BB_ROOT = r"D:/Coding/bloom-builder"
    exec(open(BB_ROOT + "/assets/blender/scripts/build_flower.py").read())

Every size comes from assets/blender/bouquet-layout.json (`flower`: stemLength, stemRadius,
headHeight, headRadius, leafZone, modelLeafBase); OPTS only holds shape choices, as fractions of those. Geometry
is computed in the layout's space (Y-up, +Z the front) and mapped to Blender by to_bl(); the
glTF exporter's +Y-up maps it back. The model contract:

  - origin = the bottom of the stem; the head starts at y = stemLength, its axis +Y;
  - the petals (and the centre) inside the head guide: a headRadius sphere whose centre is
    headHeight / 2 above the head base, never higher than headHeight above it;
  - leaves from the middle of the stem (the layout's modelLeafBase × stemLength);
  - the faceted style (DESIGN.md §7): big uneven triangles folded along a few lines, never a
    grid of rings × spokes;
  - materials Petal (recoloured from flower.colorHex on the web), Leaf, Stem, Center (fixed);
  - COLOR_0 = baked AO remapped to AO_LO..1, flat shading, no normals or UVs in the export.

Re-runnable: each run rebuilds the `flower_<key>` and `_guides_flower_<key>` collections and
saves assets/blender/flowers.blend (the flowers live in their own file, apart from wrap.blend).
"""

import json
import math
import os
import random

import bmesh
import bpy
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree

TAU = 2 * math.pi


def hex_srgb(h):
    return tuple(int(h[i : i + 2], 16) / 255 for i in (1, 3, 5))


# Base colours (packages/shared theme). Petal is recoloured on the web, so its colour only
# matters in Blender (seedPalette.flowers.tulip); the others are fixed and exported as is.
BASE_COLOURS = {
    "Petal": hex_srgb("#f0b58f"),  # seedPalette.flowers.tulip
    "Leaf": hex_srgb("#7d8f6e"),  # sceneColors.foliage
    "Stem": hex_srgb("#8a9b7b"),  # sceneColors.foliageLight
    "Center": hex_srgb("#4a3226"),  # themeColors.ink: dark stamens deep in the cup
}
MATERIALS = ("Petal", "Leaf", "Stem", "Center")
RECOLOURED = ("Petal",)

# AO is remapped to lo..1 with a gentle curve, as on the wrap (docs/plans/m6.1-wrap.md).
AO_LO, AO_CURVE = 0.65, 1.2

OPTS = {
    "tulip": {
        "tri_budget": 2000,
        # --- head: 3 outer + 3 inner petals, each a folded diamond (the faceted style, DESIGN.md
        # §7): a fan of big uneven triangles round one centre vertex pushed out, so the fold lines
        # run base → tip and across the widest (tulip-note-facets.png). Heights are along the
        # guide sphere: centre ± this × headRadius.
        "cup_bottom": -0.95,
        "cup_top": 0.7,  # tips of the outer petals
        "cup_radius": 0.68,  # widest × headRadius
        # Radius of the cup along its height (0 = bottom, 1 = the tips), × cup_radius: a rounded
        # bottom, nearly straight sides, the tips barely leaning in (a bud, its mouth showing the
        # inner petals and the centre from above, tulip-5).
        "profile": ((0.0, 0.3), (0.2, 0.8), (0.42, 0.97), (0.74, 1.0), (1.0, 0.94)),
        # A petal's outline round its centre vertex: (height up the cup 0..1, half-width × the
        # petal's half-width) for the base, lower edge, widest, shoulder and tip.
        "outline": ((0.0, 0.0), (0.22, 0.95), (0.5, 1.0), (0.8, 0.72), (1.0, 0.0)),
        "centre_at": 0.5,  # the centre vertex: on the widest line (the cross fold)
        # Half-width at the widest (radians). Outer neighbours overlap by only ~10°: a big flat
        # facet sags ~15% between its corners, so a wider overlap would cut through the neighbour.
        "outer_half": 1.13,
        "inner_half": 0.95,
        # Inner petals sit right behind the outer ones, in the notches: radius × the outer at the
        # same height (~0.85 at the widest, 0.75 at the tips), their tips leaning in. Lower down
        # the outer petals' big facets sag most, so the inner ones are smaller and narrower there.
        "inner_scale": ((0.0, 0.66), (0.25, 0.66), (0.5, 0.82), (1.0, 0.75)),
        "inner_outline": ((0.0, 0.0), (0.22, 0.7), (0.5, 1.0), (0.8, 0.72), (1.0, 0.0)),
        "inner_top": 0.92,  # their tips a little lower than the outer ones
        "bulge": 0.07,  # the centre vertex stands out × radius: the folds
        # An inner petal's centre sits in the notch, right under the outer petals' overlap: no
        # bulge there, or it would push through them.
        "inner_bulge": 0.0,
        "tuck": 0.1,  # a petal's left edge tucks under its neighbour by this × radius
        # Seeded jitter, so no two facets tilt alike: radius × radius (centre, tip, right edge
        # only: the tucked left edge keeps its margin), height × cup height, angle (radians).
        "jitter": (0.04, 0.03, 0.06),
        "petal_thickness": 0.012,  # × headRadius
        "seed": 3,
        "spin": 0.15,  # radians: the outer petals turn a little off the front
        # --- receptacle: the green swelling under the cup, from just under the head base
        "receptacle_below": 0.1,  # starts this × leafZone under the head base
        # --- centre (seen from above through the opening)
        "pistil_radius": 0.12,  # × headRadius
        "pistil_top": -0.35,  # × headRadius from the sphere centre
        "stamens": 3,
        # --- stem: 5-sided, thinner than the layout's stem radius, one gentle bend
        "stem_sides": 5,
        "stem_radius": 0.7,  # × stemRadius
        "kink_at": 0.45,  # × stemLength
        "kink": 0.6,  # sideways × stemRadius
        # --- leaves: two, long and slender (tulip-1/3), from the middle of the stem (the layout's
        # modelLeafBase, one share of stemLength each), up and out to the left and right, their
        # tips no higher than the bottom third of the cup. Faceted: a midrib fold, 8 triangles.
        "leaves": (
            # (azimuth: 0 = front, length × headHeight)
            (-1.75, 1.05),
            (1.5, 0.92),
        ),
        "leaf_width": 0.18,  # widest (full width) × leaf length
        # Leaf outline along its length: (share of the length, half-width × the widest).
        "leaf_outline": ((0.3, 1.0), (0.65, 0.72)),
        "leaf_jitter": (0.03, 0.12),  # seeded: along × length, across × width
        "leaf_tilt": (0.25, 0.6),  # from vertical: lower half, upper half (curving out)
        "leaf_fold": 0.35,  # V fold along the midrib: edges raised × width
        # Blade turned about its spine (radians) from flat across the stem's side, so a leaf at
        # the side shows its face to the front camera, not its edge.
        "leaf_twist": 1.0,
        "leaf_tip_max": 1 / 3,  # leaf tips at most this × headHeight over the head base
        "leaf_reach_max": 1.3,  # leaves reach at most this × headRadius from the stem axis
        "leaf_thickness": 0.01,  # × headRadius
        "leaf_clear": 0.1,  # leaves keep this × headRadius off the cup
    }
}


# ---------------------------------------------------------------- layout + scene helpers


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


def polar(angle, r, y):
    return Vector((math.sin(angle) * r, y, math.cos(angle) * r))


def lerp_table(table, t):
    for (t0, v0), (t1, v1) in zip(table, table[1:]):
        if t0 <= t <= t1:
            return v0 + (v1 - v0) * (t - t0) / (t1 - t0)
    return table[-1][1] if t > table[-1][0] else table[0][1]


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def get_mat(name):
    """Principled, roughness 0.9. The recoloured Petal multiplies in the AO attribute `Col` so it
    shows in Blender; the fixed materials keep a plain base colour, exported as baseColorFactor
    (the web multiplies COLOR_0 in for all)."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True  # closed shells → single-sided glTF
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    base = (*[srgb_to_linear(c) for c in BASE_COLOURS[name]], 1.0)
    if name in RECOLOURED:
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
    else:
        bsdf.inputs["Base Color"].default_value = base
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


def mesh_object(name, coll, verts, faces, mat):
    """verts in layout space. Normals are recalculated (outward) after any solidify."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([to_bl(v) for v in verts], [], faces)
    me.materials.append(mat)
    me.validate()
    obj = bpy.data.objects.new(name, me)
    coll.objects.link(obj)
    return obj


def solidify(obj, thickness):
    """Thin closed shell grown inward from the modelled (outer) surface, then applied."""
    mod = obj.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = -1.0
    mod.use_even_offset = True
    mod.use_rim = True
    dg = bpy.context.evaluated_depsgraph_get()
    new = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    old = obj.data
    obj.modifiers.clear()
    obj.data = new
    name = old.name
    bpy.data.meshes.remove(old)
    new.name = name


def finish(obj):
    """Outward normals, flat faces."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.polygons.foreach_set("use_smooth", [False] * len(obj.data.polygons))


# ---------------------------------------------------------------- tulip


def head_frame(F):
    """(centre of the head guide, its radius): headRadius sphere, headHeight/2 over the base."""
    return Vector((0.0, F["stemLength"] + F["headHeight"] / 2, 0.0)), F["headRadius"]


def cup_radius_at(F, o, t):
    _, R = head_frame(F)
    return o["cup_radius"] * R * lerp_table(o["profile"], t)


def cup_y(F, o, t):
    c, R = head_frame(F)
    return c.y + R * (o["cup_bottom"] + (o["cup_top"] - o["cup_bottom"]) * t)


def petal(F, o, rng, phi, half, scale_tab, top, bulge, inner, outline):
    """One petal: the outline (base, lower edge, widest, shoulder, tip: up the left side, down
    the right) round a centre vertex that stands out, as a fan of 8 big triangles."""
    cup_h = cup_y(F, o, 1) - cup_y(F, o, 0)
    jr, jy, ja = o["jitter"]

    def point(t, offset, radial=1.0, jitter_r=False):
        tt = t * top
        r = lerp_table(scale_tab, t) * cup_radius_at(F, o, tt) * radial
        if jitter_r:
            # Inner petals only move in (they sit right behind the outer ones); an outer petal's
            # right edge, on top of its neighbour, only out; the rest either way.
            r *= 1 + jr * rng.uniform(-1.0 if jitter_r != "out" else 0.0, 0.0 if inner else 1.0)
        y = cup_y(F, o, tt) + (jy * cup_h * rng.uniform(-1, 1) if 0 < t < 1 else 0.0)
        return polar(phi + offset, r, y)

    left = [point(t, -w * half, 1 - o["tuck"]) for t, w in outline[1:-1]]
    right = [point(t, w * half, jitter_r="out") for t, w in outline[1:-1]]
    base = point(0.0, 0.0)
    tip = point(1.0, ja * rng.uniform(-1, 1), jitter_r=True)
    ring = [base] + left + [tip] + right[::-1]
    centre = point(o["centre_at"], ja * rng.uniform(-1, 1), 1 + bulge, jitter_r=True)
    verts = ring + [centre]
    c = len(ring)
    faces = [(c, (k + 1) % c, k) for k in range(c)]
    # Wind the fan so its normals point out of the cup (the solidify grows the shell inward).
    n = (verts[faces[0][1]] - verts[c]).cross(verts[faces[0][2]] - verts[c])
    if n.dot(Vector((math.sin(phi), 0.0, math.cos(phi)))) < 0:
        faces = [f[::-1] for f in faces]
    return verts, faces


def build_petals(F, o, coll, mat):
    """3 outer + 3 inner faceted petals. A petal's left edge tucks under its neighbour (each pair
    overlaps once, cyclically); the inner ones sit in the notches right behind the outer ones.
    Every petal is a closed thin shell. Returns (object, per-petal BVH trees for the overlap
    check, triangles per petal)."""
    rng = random.Random(o["seed"])
    layers = (
        (o["spin"], o["outer_half"], ((0.0, 1.0), (1.0, 1.0)), 1.0, o["bulge"], False, o["outline"]),
        (o["spin"] + math.pi / 3, o["inner_half"], o["inner_scale"], o["inner_top"], o["inner_bulge"], True, o["inner_outline"]),
    )
    pieces = []
    for spin, half, scale_tab, top, bulge, inner, outline in layers:
        for k in range(3):
            pieces.append(petal(F, o, rng, spin + k * TAU / 3, half, scale_tab, top, bulge, inner, outline))
    trees, objs = [], []
    for n, (verts, faces) in enumerate(pieces):
        ob = mesh_object(f"tulip_petal_{n}", coll, verts, faces, mat)
        solidify(ob, o["petal_thickness"] * F["headRadius"])
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        trees.append(BVHTree.FromBMesh(bm))
        bm.free()
        objs.append(ob)
    # One object: every shell appended into the first petal's mesh.
    bm = bmesh.new()
    for ob in objs:
        bm.from_mesh(ob.data)
    obj = objs[0]
    bm.to_mesh(obj.data)
    bm.free()
    for ob in objs[1:]:
        me = ob.data
        bpy.data.objects.remove(ob, do_unlink=True)
        bpy.data.meshes.remove(me)
    obj.name = obj.data.name = "tulip_petals"
    finish(obj)
    return obj, trees, len(pieces[0][1])


def prism(verts, faces, rings, sides, phase=0.0, cap_bottom=True, cap_top=True):
    """A prism through rings of (centre Vector, radius): side quads + optional caps."""
    base = len(verts)
    for centre, r in rings:
        for s in range(sides):
            a = phase + s * TAU / sides
            verts.append(centre + Vector((math.sin(a) * r, 0.0, math.cos(a) * r)))
    for j in range(len(rings) - 1):
        for s in range(sides):
            n = (s + 1) % sides
            faces.append((base + j * sides + s, base + j * sides + n, base + (j + 1) * sides + n, base + (j + 1) * sides + s))
    if cap_bottom:
        faces.append(tuple(base + s for s in reversed(range(sides))))
    if cap_top:
        top = base + (len(rings) - 1) * sides
        faces.append(tuple(top + s for s in range(sides)))


def build_stem(F, o, coll, mat):
    """5-sided stem, origin at its bottom, one gentle bend; the receptacle swells under the cup."""
    S, sr = F["stemLength"], o["stem_radius"] * F["stemRadius"]
    n = o["stem_sides"]
    verts, faces = [], []
    kink = Vector((o["kink"] * F["stemRadius"], o["kink_at"] * S, 0.0))
    top = Vector((0.0, S - o["receptacle_below"] * F["leafZone"], 0.0))
    prism(verts, faces, [(Vector((0, 0, 0)), sr), (kink, sr * 0.95), (top, sr * 0.9)], n, cap_top=False)
    # Receptacle: from the stem up into the bottom of the cup, widening to it.
    y0 = top.y - 0.5 * sr
    y1 = cup_y(F, o, 0.06)
    r1 = 0.85 * cup_radius_at(F, o, 0.06)
    prism(verts, faces, [(Vector((0, y0, 0)), sr * 0.9), (Vector((0, (y0 + y1) / 2, 0)), 0.55 * r1 + 0.45 * sr), (Vector((0, y1, 0)), r1)], n)
    obj = mesh_object("tulip_stem", coll, verts, faces, mat)
    finish(obj)
    return obj


def build_center(F, o, coll, mat):
    """Pistil + a few stamens at the bottom of the cup (seen from above through the opening)."""
    c, R = head_frame(F)
    verts, faces = [], []
    y0 = cup_y(F, o, 0.04)
    y1 = c.y + o["pistil_top"] * R
    pr = o["pistil_radius"] * R
    prism(verts, faces, [(Vector((0, y0, 0)), pr), (Vector((0, y1, 0)), pr * 0.8)], 5)
    for k in range(o["stamens"]):
        a = o["spin"] + math.pi / 3 + k * TAU / o["stamens"]
        foot = polar(a, pr * 0.8, y0 + 0.3 * (y1 - y0))
        head = polar(a, pr * 2.4, y1 + 0.2 * R)
        prism(verts, faces, [(foot, pr * 0.35), (head, pr * 0.45)], 3, phase=a)
    obj = mesh_object("tulip_center", coll, verts, faces, mat)
    finish(obj)
    return obj


def build_leaves(F, o, coll, mat):
    """Two long slender leaves from the middle of the stem: a spine up and out (curving further
    out in its upper half), turned to face the front, folded along the midrib. Faceted: the base,
    two edge points and a midrib point at the widest and again further up, the tip: 8 triangles."""
    S, H = F["stemLength"], F["headHeight"]
    sr = o["stem_radius"] * F["stemRadius"]
    rng = random.Random(o["seed"] + 1)
    ja, jw = o["leaf_jitter"]
    verts, faces = [], []
    for (azimuth, length), at in zip(o["leaves"], F["modelLeafBase"]):
        L = length * H
        out = Vector((math.sin(azimuth), 0.0, math.cos(azimuth)))
        side = Vector((math.cos(azimuth), 0.0, -math.sin(azimuth)))
        start = Vector((0.0, at * S, 0.0)) + out * sr

        def heading(tilt):
            return Vector((out.x * math.sin(tilt), math.cos(tilt), out.z * math.sin(tilt)))

        def frame(s):
            """(spine point, across, fold normal) at share s of the length."""
            lo, hi = o["leaf_tilt"]
            p = start + heading(lo) * min(s, 0.5) * L + heading(hi) * max(0.0, s - 0.5) * L
            tilt = lo if s <= 0.5 else hi
            inward = Vector((-out.x * math.cos(tilt), math.sin(tilt), -out.z * math.cos(tilt)))
            tw = o["leaf_twist"] * min(1.0, s / 0.35)  # flat where it leaves the stem
            across = side * math.cos(tw) + inward * math.sin(tw)
            return p, across, heading(tilt).cross(across).normalized()

        base = len(verts)
        verts.append(start)
        for s, wf in o["leaf_outline"]:  # left edge, midrib, right edge
            p, across, fold = frame(s + ja * rng.uniform(-1, 1))
            w = wf * o["leaf_width"] * L / 2
            for e in (1.0, 0.0, -1.0):
                we = w * (1 + jw * rng.uniform(-1, 1))
                verts.append(p + across * e * we + fold * o["leaf_fold"] * w * abs(e))
        verts.append(frame(1.0)[0])
        b, l1, m1, r1, l2, m2, r2, t = range(base, base + 8)
        faces += [
            (b, m1, l1), (b, r1, m1),  # from the base to the widest
            (l1, m1, l2), (m1, m2, l2), (m1, r1, m2), (r1, r2, m2),  # diagonals alternate
            (l2, m2, t), (m2, r2, t),  # to the tip
        ]
    obj = mesh_object("tulip_leaves", coll, verts, faces, mat)
    solidify(obj, o["leaf_thickness"] * F["headRadius"])
    finish(obj)
    return obj


def build_guides(F, o, coll):
    """Wire head sphere (headRadius), and a ring at the leaves' limits: as high as their tips may
    go (leaf_tip_max), as wide as they may reach (leaf_reach_max)."""
    c, R = head_frame(F)
    out = []
    for name, make in (
        ("guide_head", lambda bm: bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=R)),
        ("guide_leaf_limits", lambda bm: bmesh.ops.create_circle(bm, segments=24, radius=o["leaf_reach_max"] * R)),
    ):
        bm = bmesh.new()
        make(bm)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(name, me)
        coll.objects.link(ob)
        ob.location = to_bl(c) if name == "guide_head" else to_bl((0, F["stemLength"] + o["leaf_tip_max"] * F["headHeight"], 0))
        ob.display_type = "WIRE"
        ob.hide_render = True
        out.append(ob)
    return out


# ---------------------------------------------------------------- AO


def bake_ao(objs, F):
    scene = bpy.context.scene
    prev_engine = scene.render.engine
    try:
        scene.render.engine = "CYCLES"
    except TypeError as e:
        raise RuntimeError(f"Cycles is needed for the AO bake: {e}")
    scene.cycles.samples = 64
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.light_settings.distance = 0.6 * F["headRadius"]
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


def layout_points(obj):
    """World vertices of obj back in layout space (x, y-up, z-front)."""
    out = []
    for v in obj.data.vertices:
        p = obj.matrix_world @ v.co
        out.append(Vector((p.x, p.z, -p.y)))
    return out


def validate(F, o, parts, trees):
    ok = True

    def check(cond, msg):
        nonlocal ok
        ok = ok and cond
        print(("PASS " if cond else "FAIL ") + msg)

    S, R, H = F["stemLength"], F["headRadius"], F["headHeight"]
    c, _ = head_frame(F)
    hits = [(a, b) for a in range(len(trees)) for b in range(a + 1, len(trees)) if trees[a].overlap(trees[b])]
    check(not hits, f"no petal runs through another ({len(hits)} pairs touch: {hits})")
    tris = {k: sum(len(p.vertices) - 2 for p in ob.data.polygons) for k, ob in parts.items()}
    check(sum(tris.values()) <= o["tri_budget"], f"triangles {sum(tris.values())} <= {o['tri_budget']} {tris}")
    mats = sorted({m.name for ob in parts.values() for m in ob.data.materials})
    check(mats == sorted(MATERIALS), f"materials {mats}")
    allp = [p for ob in parts.values() for p in layout_points(ob)]
    low = min(p.y for p in allp)
    check(abs(low) < 1e-6, f"origin at the bottom of the stem (min y = {low:.6f})")
    stem = layout_points(parts["stem"])
    bottom = [p for p in stem if p.y < 1e-6]
    check(bottom and max(math.hypot(p.x, p.z) for p in bottom) <= F["stemRadius"], "stem starts on the origin, within stemRadius")
    for key in ("petals", "center"):
        pts = layout_points(parts[key])
        worst = max((p - c).length for p in pts)
        check(worst <= R + 1e-6, f"{key} inside the head guide (farthest {worst / R:.3f} × headRadius)")
        top = max(p.y for p in pts) - S
        check(top <= H + 1e-6, f"{key} no higher than headHeight over the head base ({top / H:.2f} × headHeight)")
    head_low = min(p.y for p in layout_points(parts["petals"]))
    check(head_low >= S, f"petals start above the head base ({(head_low - S) * 1000:.1f} mm)")
    width = 2 * max(math.hypot(p.x, p.z) for p in layout_points(parts["petals"]))
    check(0.6 <= width / (2 * R) <= 1.0, f"head {width / (2 * R):.2f} × 2·headRadius wide (tulip: 0.6–1)")
    leaves = layout_points(parts["leaves"])
    for side, at in zip(("left", "right"), F["modelLeafBase"]):
        lo = min(p.y for p in leaves if (p.x < 0) == (side == "left"))
        check(abs(lo - at * S) <= 0.003, f"{side} leaf grows from {lo / S:.2f} × stemLength (modelLeafBase {at})")
    hi = max(p.y for p in leaves)
    check(hi - S <= o["leaf_tip_max"] * H, f"leaf tips {(hi - S) * 1000:.0f} mm over the head base (<= {o['leaf_tip_max'] * H * 1000:.0f}: the bottom of the cup)")
    # Leaves stay off the cup: at every leaf point inside the cup's height, the cup is narrower.
    gap = min(
        (math.hypot(p.x, p.z) - cup_radius_at(F, o, (p.y - cup_y(F, o, 0)) / (cup_y(F, o, 1) - cup_y(F, o, 0)))
         for p in leaves if cup_y(F, o, 0) <= p.y <= cup_y(F, o, 1)),
        default=1.0,
    )
    check(gap >= o["leaf_clear"] * R, f"leaves clear of the cup (closest {gap * 1000:.1f} mm)")
    reach = max(math.hypot(p.x, p.z) for p in leaves)
    check(reach <= o["leaf_reach_max"] * R, f"leaves reach {reach / R:.2f} × headRadius from the stem axis (<= {o['leaf_reach_max']})")
    return ok


# ---------------------------------------------------------------- in the bouquet


def mouth_height(L, angle):
    """mouthHeightAt() of the web, interpolated from the layout's edge profile."""
    prof = L["mouth"]["edgeProfile"]
    a = (angle + math.pi) % TAU - math.pi
    pts = [(prof[-1][0] - TAU, prof[-1][1])] + [tuple(q) for q in prof] + [(prof[0][0] + TAU, prof[0][1])]
    for (a0, y0), (a1, y1) in zip(pts, pts[1:]):
        if a0 <= a <= a1:
            return y0 + (y1 - y0) * (a - a0) / (a1 - a0) if a1 > a0 else y0
    return pts[-1][1]


def inner_radius(L, y, angle):
    """innerRadiusAt() of the web: radius of the inside of the paper at height y."""
    b, n, m = L["bottom"], L["neck"], L["mouth"]
    if y <= n["y"]:
        t = 1.0 if n["y"] == b["y"] else (y - b["y"]) / (n["y"] - b["y"])
        rx = rz = b["radius"] + t * (n["radius"] - b["radius"])
    else:
        t = (y - n["y"]) / (m["radiusY"] - n["y"])
        tx = 1 + (t - 1) * m["flareAbove"]["x"] if t > 1 else t
        tz = 1 + (t - 1) * m["flareAbove"]["z"] if t > 1 else t
        rx = n["radius"] + tx * (m["radiusX"] - n["radius"])
        rz = n["radius"] + tz * (m["radiusZ"] - n["radius"])
    return 1 / math.hypot(math.sin(angle) / rx, math.cos(angle) / rz)


def in_bouquet(layout, leaves):
    """Each leaf placed in every spot as the web does (stemPose: +Y turned onto stemDirection
    after `spin` round the stem): how far its tip stands over the mouth edge at its angle, and
    whether any of it runs through the paper wall under the edge. Report only."""
    up = Vector((0.0, 1.0, 0.0))
    pts = layout_points(leaves)
    sides = {"left": [p for p in pts if p.x < 0], "right": [p for p in pts if p.x >= 0]}
    rows = []
    for size in ("large", "small"):
        L = layout[size]
        for name, h in L["heads"].items():
            d = Vector((h["stemDirection"]["x"], h["stemDirection"]["y"], h["stemDirection"]["z"]))
            q = up.rotation_difference(d) @ Quaternion(up, h["spin"])
            bottom = Vector((h["stemBottom"]["x"], h["stemBottom"]["y"], h["stemBottom"]["z"]))
            cells = []
            pierce = 0.0
            for side, ps in sides.items():
                world = [bottom + q @ p for p in ps]
                tip = max(world, key=lambda w: w.y)
                ang = math.atan2(tip.x, tip.z)
                cells.append(f"{side} tip {(tip.y - mouth_height(L, ang)) * 1000:+.0f} mm at {math.degrees(ang):+.0f}°")
                for w in world:
                    a = math.atan2(w.x, w.z)
                    if w.y < mouth_height(L, a):
                        pierce = max(pierce, math.hypot(w.x, w.z) - inner_radius(L, w.y, a))
            wall = f"through the wall {pierce * 1000:.1f} mm" if pierce > 0 else "inside the paper"
            rows.append(f"{size:5} {name:9} " + " · ".join(cells) + f" · {wall}")
    return rows


# ---------------------------------------------------------------- build


def set_studio_cavity():
    """Viewport look for the review shots: Solid, Studio light, Cavity, material colours."""
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != "VIEW_3D":
                continue
            for space in area.spaces:
                if space.type == "VIEW_3D":
                    sh = space.shading
                    sh.type = "SOLID"
                    sh.light = "STUDIO"
                    sh.color_type = "MATERIAL"
                    sh.show_cavity = True
                    sh.cavity_type = "BOTH"


def build(key="tulip"):
    F = load_layout()["flower"]
    o = OPTS[key]
    coll = fresh_collection(f"flower_{key}")
    guides = fresh_collection(f"_guides_flower_{key}")
    mats = {name: get_mat(name) for name in MATERIALS}
    petals, trees, per_petal = build_petals(F, o, coll, mats["Petal"])
    print(f"INFO {per_petal} triangles per petal (before the thin shell doubles them)")
    parts = {
        "petals": petals,
        "center": build_center(F, o, coll, mats["Center"]),
        "stem": build_stem(F, o, coll, mats["Stem"]),
        "leaves": build_leaves(F, o, coll, mats["Leaf"]),
    }
    build_guides(F, o, guides)
    bake_ao(list(parts.values()), F)
    ok = validate(F, o, parts, trees)
    print(("ALL PASS — " if ok else "SOME FAIL — ") + key)
    for row in in_bouquet(load_layout(), parts["leaves"]):
        print("BOUQUET", row)
    return parts, ok


def open_flowers_file():
    """Work in assets/blender/flowers.blend, never on top of another .blend (wrap.blend)."""
    path = os.path.join(root_dir(), "assets", "blender", "flowers.blend")
    current = os.path.normcase(os.path.abspath(bpy.data.filepath)) if bpy.data.filepath else ""
    if current == os.path.normcase(os.path.abspath(path)) or (not current and not bpy.data.is_dirty):
        return path  # flowers.blend, or a fresh session: build here
    if bpy.data.is_dirty and not globals().get("BB_DISCARD"):
        raise RuntimeError(f"{bpy.data.filepath or 'the open file'} has unsaved changes: save it first")
    if os.path.exists(path):
        bpy.ops.wm.open_mainfile(filepath=path)
    else:
        bpy.ops.wm.read_homefile(use_empty=True)
    return path


def main():
    path = open_flowers_file()
    results = {}
    for key in globals().get("BB_FLOWERS") or list(OPTS):
        _, results[key] = build(key)
    set_studio_cavity()
    for ob in bpy.context.view_layer.objects:
        ob.select_set(False)
    if globals().get("BB_SAVE", True):
        bpy.ops.wm.save_as_mainfile(filepath=path)
        print("saved", path)
    return results


main()
