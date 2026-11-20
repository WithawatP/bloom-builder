"""Filler greenery for the bouquet builder (docs/SPEC.md §6–7, M6.4): eucalyptus, fern and dusty
miller sprigs the scene tucks round the heads and into empty slots.

Run inside Blender (the MCP's execute-code tool, or `blender -b --python`):

    BB_ROOT = r"D:/Coding/bloom-builder"
    exec(open(BB_ROOT + "/assets/blender/scripts/build_filler.py").read())

Sizes come from assets/blender/bouquet-layout.json (`filler`: length, radius, leafStart, from
apps/web/lib/builder/bouquet-layout.ts); OPTS only holds shape choices, as fractions of those.
Geometry is computed in the layout's space (Y-up, +Z the front) and mapped to Blender by to_bl();
the glTF exporter's +Y-up maps it back. The model contract:

  - origin = the bottom of the stem, the sprig's axis +Y, its tip at y = filler.length (the web
    aims the axis from the neck of the cone at the tip, so a bend must come back to the axis);
  - bare stem below filler.leafStart × length; the leaves within filler.radius of the axis;
  - the faceted style (DESIGN.md §7): leaves of a few big uneven triangles folded along the
    midrib, seeded vertex jitter, stems 3–5-sided prisms — never rings × spokes;
  - materials Leaf and Stem (fixed colours: sceneColors.filler in packages/shared, also set on
    the web), COLOR_0 = baked AO remapped to AO_LO..1, flat shading, no normals or UVs;
  - at most 600 triangles and 60 KB (pnpm models:check).

Re-runnable: each run rebuilds the `filler_<kind>` collections and saves
assets/blender/fillers.blend (its own file, apart from flowers.blend and wrap.blend). Then export
with assets/blender/export.py, `pnpm models:compress` and `pnpm models:check`.
"""

import json
import math
import os
import random

import bmesh
import bpy
from mathutils import Vector

TAU = 2 * math.pi


def hex_srgb(h):
    return tuple(int(h[i : i + 2], 16) / 255 for i in (1, 3, 5))


# Fixed colours: copies of sceneColors.filler (packages/shared/src/theme.ts, DESIGN.md §7).
COLOURS = {
    "eucalyptus": {"Leaf": "#8fa59c", "Stem": "#857a6c"},
    "fern": {"Leaf": "#6f9a4f", "Stem": "#5f8545"},
    "dustymiller": {"Leaf": "#aab4a6", "Stem": "#98a394"},
}
MATERIALS = ("Leaf", "Stem")
AO_LO, AO_CURVE = 0.68, 1.2
TRI_BUDGET = 600

OPTS = {
    # Silver-dollar eucalyptus: a thin arching stem with pairs of round, flat "coin" leaves, each
    # pair turned a quarter from the last, smaller towards the tip.
    "eucalyptus": {
        "seed": 31,
        "stem_sides": 4,
        "stem_radius": (0.075, 0.04),  # × radius, bottom → tip
        "bend": 0.2,  # sideways arch × radius (back on the axis at the tip)
        "pairs": 7,
        "pair_span": (0.33, 0.87),  # where the pairs grow, × length
        "leaf_radius": (0.4, 0.24),  # first → last pair, × radius
        "leaf_rim": 7,  # rim points of a coin
        "leaf_offset": 0.95,  # coin centre off the stem × its own radius
        "leaf_lift": 0.95,  # coins tilt up from flat (radians): facing out more than up
        "leaf_fold": 0.18,  # the coin's centre pushed out × its radius (a low pyramid)
        "rim_jitter": 0.14,
        "thickness": 0.025,  # × radius
    },
    # Fern frond: a curved rachis with pointed leaflets left and right in the frond's plane,
    # shorter towards the tip, ending in a single leaflet.
    "fern": {
        "seed": 47,
        "stem_sides": 3,
        "stem_radius": (0.055, 0.025),
        "bend": 0.16,
        "pairs": 10,
        "pair_span": (0.31, 0.9),
        "pinna_length": (0.78, 0.24),  # × radius, first → last pair
        "pinna_width": 0.32,  # × its length
        "pinna_angle": 0.95,  # radians off the rachis (towards the tip)
        "pinna_fold": 0.28,  # midline pushed out × half width
        "stagger": 0.35,  # right leaflets sit this share of a step above the left ones
        "frond_twist": 0.5,  # the frond plane turns this much from bottom to tip (radians)
        "jitter": 0.12,
        "thickness": 0.02,
    },
    # Dusty miller: a short stem and four broad lobed silver leaves fanning up from one point.
    "dustymiller": {
        "seed": 53,
        "stem_sides": 5,
        "stem_radius": (0.09, 0.075),
        "bend": 0.0,
        "leaf_start": 0.36,  # × length: a short bare stem, then the leaves fan from one point
        "leaves": (  # (azimuth round the axis, tilt out, length × the leafy part)
            (0.35, 0.24, 1.0),
            (1.95, 0.28, 0.84),
            (3.5, 0.22, 0.92),
            (5.0, 0.3, 0.76),
        ),
        "leaf_width": 0.42,  # half width at the widest lobe × radius
        # Outline of one side, base → tip: (share of length, width × leaf_width): sinuses and
        # rounded lobes in turn.
        "outline": ((0.14, 0.28), (0.28, 0.9), (0.42, 0.42), (0.56, 1.0), (0.69, 0.45), (0.82, 0.72), (0.93, 0.3)),
        "fold": 0.3,  # midrib pushed out × half width
        "jitter": 0.1,
        "thickness": 0.025,
    },
}


# ---------------------------------------------------------------- helpers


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


def from_bl(v):
    return Vector((v[0], v[2], -v[1]))


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def get_mat(kind, name):
    """Principled, roughness 0.9, a plain base colour (the web multiplies COLOR_0 in). One
    material per kind and role, exported under the plain role name."""
    full = f"{name}.{kind}"
    mat = bpy.data.materials.get(full) or bpy.data.materials.new(full)
    mat.use_nodes = True
    mat.use_backface_culling = True  # closed shells → single-sided glTF
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    base = (*[srgb_to_linear(c) for c in hex_srgb(COLOURS[kind][name])], 1.0)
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
        bpy.data.collections.remove(old)
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    return coll


def mesh_object(name, coll, verts, faces, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata([to_bl(v) for v in verts], [], faces)
    me.materials.append(mat)
    me.validate()
    obj = bpy.data.objects.new(name, me)
    coll.objects.link(obj)
    return obj


def solidify(obj, thickness):
    """Thin closed shell grown behind the modelled surface, then applied."""
    mod = obj.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = 0.0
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
    """Triangulated, outward normals, flat faces."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.polygons.foreach_set("use_smooth", [False] * len(obj.data.polygons))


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


def spine(G, o, s):
    """Point on the sprig's centre line at share s of its length: an arch that leaves and comes
    back to the axis (so the tip is on it)."""
    return Vector((o["bend"] * G["radius"] * math.sin(math.pi * s), s * G["length"], 0.0))


def tangent(G, o, s):
    d = 1e-3
    return (spine(G, o, min(1.0, s + d)) - spine(G, o, max(0.0, s - d))).normalized()


def build_stem(G, o, coll, mat, top=1.0, name="stem"):
    """Faceted stem along the spine, a ring every quarter of the way."""
    r0, r1 = (f * G["radius"] for f in o["stem_radius"])
    steps = [0.0, 0.25, 0.5, 0.75, 1.0]
    rings = [(spine(G, o, s * top), r0 + (r1 - r0) * s) for s in steps]
    verts, faces = [], []
    prism(verts, faces, rings, o["stem_sides"], phase=0.4)
    obj = mesh_object(name, coll, verts, faces, mat)
    finish(obj)
    return obj


def frame_at(G, o, s, azimuth):
    """(point, out, side): the spine point, the horizontal direction `azimuth` round the axis
    (0 = front) and the direction across it."""
    p = spine(G, o, s)
    out = Vector((math.sin(azimuth), 0.0, math.cos(azimuth)))
    side = Vector((math.cos(azimuth), 0.0, -math.sin(azimuth)))
    return p, out, side


# ---------------------------------------------------------------- kinds


def build_eucalyptus(G, o, coll, mats):
    rng = random.Random(o["seed"])
    R = G["radius"]
    verts, faces = [], []
    n = o["pairs"]
    for k in range(n):
        t = k / (n - 1)
        s = o["pair_span"][0] + (o["pair_span"][1] - o["pair_span"][0]) * t
        r = (o["leaf_radius"][0] + (o["leaf_radius"][1] - o["leaf_radius"][0]) * t) * R
        turn = k * math.pi / 2 + rng.uniform(-0.25, 0.25)
        for a in (turn, turn + math.pi):
            p, out, side = frame_at(G, o, s, a)
            lift = o["leaf_lift"] + rng.uniform(-0.12, 0.12)
            # The coin's plane: across (side) and up-and-out (radial, tilted up by `lift`).
            radial = (out * math.cos(lift) + Vector((0, 1, 0)) * math.sin(lift)).normalized()
            normal = side.cross(radial).normalized()
            centre = p + radial * r * o["leaf_offset"]
            base = len(verts)
            verts.append(centre + normal * r * o["leaf_fold"])
            m = o["leaf_rim"]
            phase = rng.uniform(0, TAU)
            for j in range(m):
                th = phase + j * TAU / m + rng.uniform(-0.18, 0.18)
                rr = r * (1 + o["rim_jitter"] * rng.uniform(-1, 1))
                verts.append(centre + side * math.cos(th) * rr + radial * math.sin(th) * rr)
            for j in range(m):
                faces.append((base, base + 1 + j, base + 1 + (j + 1) % m))
    leaves = mesh_object("eucalyptus_leaves", coll, verts, faces, mats["Leaf"])
    solidify(leaves, o["thickness"] * R)
    finish(leaves)
    # The stem ends just above the last pair (a bare tip would read as a stick over the flowers).
    top = o["pair_span"][1] + 0.03
    return {"leaves": leaves, "stem": build_stem(G, o, coll, mats["Stem"], top=top, name="eucalyptus_stem")}


def build_fern(G, o, coll, mats):
    rng = random.Random(o["seed"])
    R = G["radius"]
    verts, faces = [], []

    def pinna(s, side_sign, length):
        """One pointed leaflet: base on the rachis, widest a third of the way, tip; folded along
        its midline (4 triangles)."""
        twist = o["frond_twist"] * s
        p, _, _ = frame_at(G, o, s, 0.0)
        up = tangent(G, o, s)
        across = Vector((math.cos(twist), 0.0, -math.sin(twist))) * side_sign
        normal = across.cross(up).normalized() * side_sign
        ang = o["pinna_angle"] + o["jitter"] * rng.uniform(-1, 1)
        d = (across * math.sin(ang) + up * math.cos(ang)).normalized()
        w = o["pinna_width"] * length / 2 * (1 + o["jitter"] * rng.uniform(-1, 1))
        lat = d.cross(normal).normalized()
        b = len(verts)
        verts.append(p)
        wide = p + d * length * 0.38
        verts.append(wide + lat * w)
        verts.append(wide + normal * w * o["pinna_fold"])
        verts.append(wide - lat * w)
        verts.append(p + d * length * (1 + o["jitter"] * rng.uniform(-0.5, 0.5)))
        faces.extend([(b, b + 1, b + 2), (b, b + 2, b + 3), (b + 1, b + 4, b + 2), (b + 2, b + 4, b + 3)])

    n = o["pairs"]
    step = (o["pair_span"][1] - o["pair_span"][0]) / (n - 1)
    for k in range(n):
        t = k / (n - 1)
        s = o["pair_span"][0] + step * k
        length = (o["pinna_length"][0] + (o["pinna_length"][1] - o["pinna_length"][0]) * t) * R
        pinna(s, -1, length)
        pinna(min(0.97, s + o["stagger"] * step), 1, length * 0.95)
    # The terminal leaflet, straight up the end of the rachis.
    s = 0.93
    p = spine(G, o, s)
    tip = spine(G, o, 1.0)
    w = o["pinna_width"] * o["pinna_length"][1] * R / 2
    lat = Vector((1, 0, 0))
    b = len(verts)
    verts.extend([p, (p + tip) / 2 + lat * w, (p + tip) / 2 + Vector((0, 0, w * o["pinna_fold"])), (p + tip) / 2 - lat * w, tip])
    faces.extend([(b, b + 1, b + 2), (b, b + 2, b + 3), (b + 1, b + 4, b + 2), (b + 2, b + 4, b + 3)])
    leaves = mesh_object("fern_leaves", coll, verts, faces, mats["Leaf"])
    solidify(leaves, o["thickness"] * R)
    finish(leaves)
    return {"leaves": leaves, "stem": build_stem(G, o, coll, mats["Stem"], top=0.93, name="fern_stem")}


def build_dustymiller(G, o, coll, mats):
    rng = random.Random(o["seed"])
    R, Lg = G["radius"], G["length"]
    start = o.get("leaf_start", G["leafStart"])
    verts, faces = [], []
    for azimuth, tilt, share in o["leaves"]:
        p, out, side = frame_at(G, o, start, azimuth)
        length = share * (1 - start) * Lg
        up = (Vector((0, 1, 0)) * math.cos(tilt) + out * math.sin(tilt)).normalized()
        normal = side.cross(up).normalized()  # faces outward
        hw = o["leaf_width"] * R

        def at(s, w, lift=0.0):
            return p + up * (s * length) + side * w + normal * lift

        # Midrib points (pushed out a little: the fold) at the lobes, then the outline.
        mid = [p]
        left, right = [], []
        for s, wf in o["outline"]:
            j = 1 + o["jitter"] * rng.uniform(-1, 1)
            left.append(at(s + 0.02 * rng.uniform(-1, 1), -wf * hw * j))
            right.append(at(s + 0.02 * rng.uniform(-1, 1), wf * hw * (1 + o["jitter"] * rng.uniform(-1, 1))))
        for s in (0.3, 0.57, 0.83):
            mid.append(at(s, 0.0, o["fold"] * hw))
        tip = at(1.0, 0.0)
        b = len(verts)
        verts.extend(mid + left + right + [tip])
        m = len(mid)
        L0 = b + m
        R0 = L0 + len(left)
        T = R0 + len(right)
        # Which midrib point each outline point fans to (by height).
        mid_s = [0.0, 0.3, 0.57, 0.83]

        def near(s):
            return min(range(m), key=lambda i: abs(mid_s[i] - s))

        for edge0, sign in ((L0, 1), (R0, -1)):
            pts = [b] + [edge0 + i for i in range(len(o["outline"]))] + [T]
            ss = [0.0] + [s for s, _ in o["outline"]] + [1.0]
            for i in range(len(pts) - 1):
                a, c = pts[i], pts[i + 1]
                ma, mc = b + near(ss[i]), b + near(ss[i + 1])
                if a != ma and c != ma:
                    faces.append((a, c, ma) if sign > 0 else (c, a, ma))
                if mc != ma and c != mc:
                    faces.append((c, mc, ma) if sign > 0 else (mc, c, ma))
            # Last midrib point to the tip.
        leaves_tip_mid = b + m - 1
        faces.append((T, leaves_tip_mid, R0 + len(o["outline"]) - 1))
    leaves = mesh_object("dustymiller_leaves", coll, verts, faces, mats["Leaf"])
    bm = bmesh.new()
    bm.from_mesh(leaves.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(leaves.data)
    bm.free()
    solidify(leaves, o["thickness"] * R)
    finish(leaves)
    return {"leaves": leaves, "stem": build_stem(G, o, coll, mats["Stem"], top=start + 0.02, name="dustymiller_stem")}


BUILDERS = {"eucalyptus": build_eucalyptus, "fern": build_fern, "dustymiller": build_dustymiller}


# ---------------------------------------------------------------- AO


def bake_ao(objs, G):
    scene = bpy.context.scene
    prev_engine = scene.render.engine
    try:
        scene.render.engine = "CYCLES"
    except TypeError as e:
        raise RuntimeError(f"Cycles is needed for the AO bake: {e}")
    scene.cycles.samples = 64
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.light_settings.distance = 0.5 * G["radius"]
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
    view_layer = bpy.context.view_layer
    for ob in view_layer.objects:
        ob.select_set(False)
    for ob in objs:
        ob.select_set(True)
    view_layer.objects.active = objs[0]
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


def validate(G, kind, parts):
    ok = True

    def check(cond, msg):
        nonlocal ok
        ok &= bool(cond)
        print(("PASS " if cond else "FAIL ") + f"{kind}: {msg}")

    tris = sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in parts.values())
    check(tris <= TRI_BUDGET, f"{tris} triangles <= {TRI_BUDGET}")
    pts = {name: [from_bl(ob.matrix_world @ v.co) for v in ob.data.vertices] for name, ob in parts.items()}
    every = [p for ps in pts.values() for p in ps]
    lo = min(p.y for p in every)
    hi = max(p.y for p in every)
    check(abs(lo) < 1e-3, f"origin at the bottom of the stem (min y {lo * 1000:.1f} mm)")
    check(hi <= G["length"] + 1e-3, f"tip within the length ({hi:.4f} <= {G['length']})")
    reach = max(math.hypot(p.x, p.z) for p in every)
    check(reach <= G["radius"] + 1e-4, f"within the radius of the axis ({reach * 1000:.1f} <= {G['radius'] * 1000:.0f} mm)")
    low_leaf = min(p.y for p in pts["leaves"])
    check(low_leaf >= G["leafStart"] * G["length"] - 0.004, f"leaves start at {low_leaf / G['length']:.2f} × length (>= {G['leafStart']} - 4 mm)")
    stem_reach = max(math.hypot(p.x, p.z) for p in pts["stem"] if p.y < G["leafStart"] * G["length"])
    check(stem_reach < 0.25 * G["radius"], f"bare stem below the leaves ({stem_reach * 1000:.1f} mm off the axis)")
    names = sorted({m.name.split(".")[0] for ob in parts.values() for m in ob.data.materials})
    check(names == ["Leaf", "Stem"], f"materials {names}")
    has_ao = all("Col" in ob.data.color_attributes for ob in parts.values())
    check(has_ao, "AO in the colour attribute")
    print(f"INFO {kind}: {tris} triangles")
    return ok


# ---------------------------------------------------------------- main


def build(kind):
    G = load_layout()["filler"]
    o = OPTS[kind]
    coll = fresh_collection(f"filler_{kind}")
    mats = {name: get_mat(kind, name) for name in MATERIALS}
    parts = BUILDERS[kind](G, o, coll, mats)
    bake_ao(list(parts.values()), G)
    # Spread the collections apart in the viewport only (object offset; the export keeps each
    # collection on its own origin via the collection's instance offset being zero).
    return parts, validate(G, kind, parts)


def fillers_file():
    """Work in assets/blender/fillers.blend, never on top of another .blend."""
    path = os.path.join(root_dir(), "assets", "blender", "fillers.blend")
    current = os.path.normcase(os.path.abspath(bpy.data.filepath)) if bpy.data.filepath else ""
    if current == os.path.normcase(os.path.abspath(path)):
        return path, True
    if not current and not bpy.data.is_dirty:
        return path, True
    return path, False


def main():
    path, here = fillers_file()
    if not here:
        # Opening a file mid-script leaves a stale context for the bake: open it, then run again.
        if bpy.data.is_dirty and not globals().get("BB_DISCARD"):
            raise RuntimeError(f"{bpy.data.filepath or 'the open file'} has unsaved changes: save it first")
        if os.path.exists(path):
            bpy.ops.wm.open_mainfile(filepath=path)
        else:
            bpy.ops.wm.read_homefile(use_empty=True)
        print("OPENED", path, "- run the script again to build")
        return None
    results = {}
    for kind in globals().get("BB_FILLERS") or list(OPTS):
        _, results[kind] = build(kind)
    print("ALL PASS" if all(results.values()) else "SOME FAIL", results)
    if globals().get("BB_SAVE", True):
        bpy.ops.wm.save_as_mainfile(filepath=path)
        print("saved", path)
    return results


main()
