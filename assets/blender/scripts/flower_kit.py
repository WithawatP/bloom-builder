"""Shared pieces of the flower models (docs/SPEC.md §7, DESIGN.md §7): layout, materials, mesh
helpers, the faceted petal and leaf, AO bake and the checks every flower runs. Imported by
build_flower.py (the tulip), flower_parts.py and flower_<kind>.py (every other flower, M6.5); not run
on its own.

Geometry is computed in the layout's space (Y-up, +Z the front) and mapped to Blender by to_bl();
the glTF exporter's +Y-up maps it back.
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

# Set by the caller (build_flower.py) before anything reads the layout.
BB_ROOT = None


def hex_srgb(h):
    return tuple(int(h[i : i + 2], 16) / 255 for i in (1, 3, 5))


# Fixed colours shared by every flower (packages/shared theme): one foliage green (DESIGN.md §7).
LEAF = hex_srgb("#7d8f6e")  # sceneColors.foliage
STEM = hex_srgb("#8a9b7b")  # sceneColors.foliageLight

# AO is remapped to lo..1 with a gentle curve, as on the wrap (docs/plans/m6.1-wrap.md).
AO_LO, AO_CURVE = 0.65, 1.2


# ---------------------------------------------------------------- layout + scene helpers


def root_dir():
    if BB_ROOT:
        return BB_ROOT
    raise RuntimeError("flower_kit.BB_ROOT is not set")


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


def get_mat(name, colour, recoloured=False):
    """Principled, roughness 0.9. A recoloured material (Petal) multiplies in the AO attribute
    `Col` so it shows in Blender; the fixed ones keep a plain base colour, exported as
    baseColorFactor (the web multiplies COLOR_0 in for all). `name` may carry a `.<kind>` suffix
    (Center.daisy): export.py drops it, so each flower keeps its own fixed colour in one .blend."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True  # closed shells → single-sided glTF
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    base = (*[srgb_to_linear(c) for c in colour], 1.0)
    if recoloured:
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


def join_objects(objs, name):
    """Append every mesh into the first object's mesh; the others are removed."""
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
    obj.name = obj.data.name = name
    return obj


def bvh_of(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


def head_frame(F):
    """(centre of the head guide, its radius): headRadius sphere, headHeight/2 over the base."""
    return Vector((0.0, F["stemLength"] + F["headHeight"] / 2, 0.0)), F["headRadius"]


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


def frame_axes(axis):
    """Two unit vectors perpendicular to `axis` (and each other): (side, up-ish)."""
    axis = axis.normalized()
    ref = Vector((0.0, 0.0, 1.0)) if abs(axis.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    u = axis.cross(ref).normalized()
    v = u.cross(axis).normalized()
    return u, v


def tube(verts, faces, points, radii, sides, phase=0.0, cap_bottom=True, cap_top=True):
    """A prism along a polyline (any direction): rings perpendicular to each segment's mean
    direction. Used for bent necks, branches, filaments."""
    base = len(verts)
    n = len(points)
    for i, (p, r) in enumerate(zip(points, radii)):
        d = (points[min(i + 1, n - 1)] - points[max(i - 1, 0)]).normalized()
        u, v = frame_axes(d)
        for s in range(sides):
            a = phase + s * TAU / sides
            verts.append(p + (u * math.cos(a) + v * math.sin(a)) * r)
    for j in range(n - 1):
        for s in range(sides):
            k = (s + 1) % sides
            faces.append((base + j * sides + s, base + j * sides + k, base + (j + 1) * sides + k, base + (j + 1) * sides + s))
    if cap_bottom:
        faces.append(tuple(base + s for s in reversed(range(sides))))
    if cap_top:
        top = base + (n - 1) * sides
        faces.append(tuple(top + s for s in range(sides)))


def stem_tube(verts, faces, points, radii, sides, phase=0.0):
    """A closed stem from the origin up a polyline: one tube, so the stem and the neck under the
    head are a single surface (no seam, one AO falloff). The first ring lies flat at y = points[0].y
    (the model's origin is the bottom of the stem); each next ring is the previous one carried along
    the bend (parallel transport), so the facets never twist from ring to ring. Both ends capped:
    a closed shell keeps recalc_face_normals pointing out (an open end flipped the stem inside out,
    and the AO bake then darkened it, M6.5 round 2)."""
    base = len(verts)
    n = len(points)
    u, v = Vector((1.0, 0.0, 0.0)), Vector((0.0, 0.0, 1.0))
    prev = Vector((0.0, 1.0, 0.0))
    for i, (p, r) in enumerate(zip(points, radii)):
        if i == 0:
            d = prev
        else:
            d = (points[min(i + 1, n - 1)] - points[i - 1]).normalized()
            q = prev.rotation_difference(d)
            u, v = q @ u, q @ v
            prev = d
        for s in range(sides):
            a = phase + s * TAU / sides
            verts.append(p + (u * math.sin(a) + v * math.cos(a)) * r)
    for j in range(n - 1):
        for s in range(sides):
            k = (s + 1) % sides
            faces.append((base + j * sides + s, base + j * sides + k, base + (j + 1) * sides + k, base + (j + 1) * sides + s))
    faces.append(tuple(base + s for s in reversed(range(sides))))
    top = base + (n - 1) * sides
    faces.append(tuple(top + s for s in range(sides)))


def faceted_blob(verts, faces, centre, radii, axis, rng, rings=((0.55, 6), (0.0, 7)), jitter=0.12, phase=0.0, bottom=True):
    """A low-poly closed dome/ball: an apex, a few uneven rings (height share along `axis` from
    -1..1, vertex count) and a bottom point. Each ring has its own count and a random turn, so the
    faces are big uneven triangles, never a grid (DESIGN.md §7). radii = (across, along)."""
    rx, ry = radii
    axis = axis.normalized()
    u, v = frame_axes(axis)
    base = len(verts)

    def at(h, a, r):
        rr = r * (1 + jitter * rng.uniform(-1, 1))
        return centre + axis * (h * ry * (1 + jitter * 0.5 * rng.uniform(-1, 1))) + (u * math.cos(a) + v * math.sin(a)) * rr * rx

    verts.append(centre + axis * ry)  # apex
    ring_ids = []
    for h, count in rings:
        turn = phase + rng.uniform(0, TAU / count)
        ids = []
        for k in range(count):
            r = math.sqrt(max(0.0, 1 - h * h))
            verts.append(at(h, turn + k * TAU / count, r))
            ids.append(len(verts) - 1)
        ring_ids.append(ids)
    if bottom:
        verts.append(centre - axis * ry)
    else:
        verts.append(centre - axis * (0.15 * ry))
    bottom_id = len(verts) - 1

    def fan(ids, tip, up):
        m = len(ids)
        for k in range(m):
            a, b = ids[k], ids[(k + 1) % m]
            faces.append((tip, a, b) if up else (tip, b, a))

    def band(lo, hi):
        """Triangulate between two rings with different counts, by angle (zipper)."""
        def ang(i):
            d = verts[i] - centre
            return math.atan2(d.dot(v), d.dot(u)) % TAU
        a_ids = sorted(lo, key=ang)
        b_ids = sorted(hi, key=ang)
        ia = ib = 0
        na, nb = len(a_ids), len(b_ids)
        while ia < na or ib < nb:
            a0, a1 = a_ids[ia % na], a_ids[(ia + 1) % na]
            b0, b1 = b_ids[ib % nb], b_ids[(ib + 1) % nb]
            ta = ang(a1) + (TAU if ia + 1 >= na else 0)
            tb = ang(b1) + (TAU if ib + 1 >= nb else 0)
            if ib >= nb or (ia < na and ta <= tb):
                faces.append((a0, a1, b0))
                ia += 1
            else:
                faces.append((a0, b1, b0))
                ib += 1

    fan(ring_ids[0], base, True)
    for lo_ids, hi_ids in zip(ring_ids[1:], ring_ids):
        band(lo_ids, hi_ids)
    fan(ring_ids[-1], bottom_id, False)


# ---------------------------------------------------------------- the faceted petal


class PetalFrame:
    """A petal's surface: a spine from `base` that starts along `up` and bends toward `out` by the
    angle table `curl` (radians, share of the length → angle from `up`), `width` the half-width at
    the widest; `cup` (share → × width) lifts the edges along the petal's outer normal (negative =
    a spoon, edges in toward the flower's centre; positive = edges rolled back)."""

    def __init__(self, base, up, out, length, width, curl, cup=((0.0, 0.0), (1.0, 0.0)), steps=10):
        self.base = Vector(base)
        self.up = up.normalized()
        self.out = (out - self.up * out.dot(self.up)).normalized()
        self.across = self.up.cross(self.out).normalized()
        self.length, self.width = length, width
        self.curl, self.cup = curl, cup
        self.samples = [(0.0, self.base.copy())]
        p = self.base.copy()
        for i in range(steps):
            t0, t1 = i / steps, (i + 1) / steps
            th = lerp_table(curl, (t0 + t1) / 2)
            p = p + (self.up * math.cos(th) + self.out * math.sin(th)) * (length / steps)
            self.samples.append((t1, p.copy()))

    def spine(self, t):
        for (t0, p0), (t1, p1) in zip(self.samples, self.samples[1:]):
            if t0 <= t <= t1:
                return p0.lerp(p1, (t - t0) / (t1 - t0))
        return self.samples[-1][1].copy()

    def normal(self, t):
        th = lerp_table(self.curl, t)
        return (self.out * math.cos(th) - self.up * math.sin(th)).normalized()

    def point(self, t, s, n=0.0):
        """s: across, -1 (left) .. 1 (right) × width; n: along the outer normal × width."""
        lift = lerp_table(self.cup, t) * s * s + n
        return self.spine(t) + self.across * (s * self.width) + self.normal(t) * (lift * self.width)


def petal_sheet(frame, outline, rng, tip=(1.0, 0.0), centre=(0.5, 0.0), bulge=0.06, tuck=0.0, jitter=(0.05, 0.03, 0.06), right=None):
    """One faceted petal (DESIGN.md §7): the outline — base, the left side `outline` [(t, w)] up to
    `tip` (t, s), down the right side (mirrored, or `right`) — fanned round one centre vertex that
    stands out by `bulge` × width: fold lines base → tip and across the widest. The left edge tucks
    under its neighbour by `tuck` × width. Seeded jitter (normal, along, across) × width so no two
    facets tilt alike. Returns (verts, faces) wound with the normals out of the flower."""
    jn, jt, js = jitter

    def pt(t, s, n=0.0, free=True):
        if free:
            n += jn * rng.uniform(-1, 1)
            t = min(1.0, max(0.0, t + jt * rng.uniform(-1, 1)))
            s += js * rng.uniform(-1, 1)
        return frame.point(t, s, n)

    right = right or outline
    left_pts = [pt(t, -w, -tuck * w) for t, w in outline]
    right_pts = [pt(t, w) for t, w in right]
    ring = [frame.point(0.0, 0.0)] + left_pts + [pt(tip[0], tip[1])] + right_pts[::-1]
    c = pt(centre[0], centre[1], bulge)
    verts = ring + [c]
    m = len(ring)
    faces = [(m, (k + 1) % m, k) for k in range(m)]
    nrm = (verts[faces[0][1]] - verts[m]).cross(verts[faces[0][2]] - verts[m])
    if nrm.dot(frame.normal(centre[0])) < 0:
        faces = [f[::-1] for f in faces]
    return verts, faces


def petals_object(name, coll, mat, pieces, thickness):
    """Each (verts, faces) piece becomes a closed thin shell; all joined into one object. Returns
    (object, BVH tree per piece)."""
    objs, trees = [], []
    for n, (verts, faces) in enumerate(pieces):
        ob = mesh_object(f"{name}_{n}", coll, verts, faces, mat)
        solidify(ob, thickness)
        trees.append(bvh_of(ob))
        objs.append(ob)
    obj = join_objects(objs, name)
    finish(obj)
    return obj, trees


# ---------------------------------------------------------------- stem + leaves


def build_stem(F, o, coll, mat, name, receptacle):
    """Stem prism (`stem_sides`), origin at its bottom, one gentle bend; the receptacle swells from
    under the head base up to `receptacle` = (y, radius) — the bottom of the head."""
    S, sr = F["stemLength"], o["stem_radius"] * F["stemRadius"]
    n = o["stem_sides"]
    verts, faces = [], []
    kink = Vector((o["kink"] * F["stemRadius"], o["kink_at"] * S, 0.0))
    top = Vector((0.0, S - o["receptacle_below"] * F["leafZone"], 0.0))
    y1, r1 = receptacle
    pts = [Vector((0, 0, 0)), kink, top, Vector((0, (top.y + y1) / 2, 0)), Vector((0, y1, 0))]
    stem_tube(verts, faces, pts, [sr, sr * 0.95, sr * 0.9, 0.55 * r1 + 0.45 * sr, r1], n)
    obj = mesh_object(name, coll, verts, faces, mat)
    finish(obj)
    return obj


def leaf_blades(F, o, rng):
    """(verts, faces) of the long leaves from the middle of the stem (the layout's modelLeafBase,
    one share of stemLength each): a spine up and out (curving further out in its upper half),
    turned to face the front, folded along the midrib. Faceted: the base, two edge points and a
    midrib point at the widest and again further up, the tip: 8 triangles."""
    S, H = F["stemLength"], F.get("leafHeadHeight", F["headHeight"])
    sr = o["stem_radius"] * F["stemRadius"]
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
    return verts, faces


def build_leaves(F, o, coll, mat, name, extra=None):
    """The leaves (leaf_blades) plus any `extra` (verts, faces) pieces in Leaf (sepals, bracts,
    calyx teeth), as one thin closed shell."""
    rng = random.Random(o["seed"] + 1)
    verts, faces = leaf_blades(F, o, rng)
    for ev, ef in extra or ():
        off = len(verts)
        verts += ev
        faces += [tuple(i + off for i in f) for f in ef]
    obj = mesh_object(name, coll, verts, faces, mat)
    solidify(obj, o["leaf_thickness"] * F.get("leafHeadRadius", F["headRadius"]))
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


def triangles(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


class Checker:
    def __init__(self):
        self.ok = True
        self.lines = []

    def __call__(self, cond, msg, hard=True):
        if hard:
            self.ok = self.ok and cond
        tag = ("PASS " if cond else "FAIL ") if hard else ("INFO ")
        self.lines.append(tag + msg)
        print(tag + msg)


def validate_common(F, o, parts, check, materials, head_keys=("petals",), width_range=(0.6, 1.0)):
    """The contract every flower meets (SPEC §7): budget, materials, origin, stem, head inside the
    guide and under headHeight, leaves from modelLeafBase, tips low, reach, off the petals."""
    S, R, H = F["stemLength"], F["headRadius"], F["headHeight"]
    c, _ = head_frame(F)
    tris = {k: triangles(ob) for k, ob in parts.items()}
    check(sum(tris.values()) <= o["tri_budget"], f"triangles {sum(tris.values())} <= {o['tri_budget']} {tris}")
    mats = sorted({m.name for ob in parts.values() for m in ob.data.materials})
    check(mats == sorted(materials), f"materials {mats}")
    allp = [p for ob in parts.values() for p in layout_points(ob)]
    low = min(p.y for p in allp)
    check(abs(low) < 1e-6, f"origin at the bottom of the stem (min y = {low:.6f})")
    stem = layout_points(parts["stem"])
    bottom = [p for p in stem if p.y < 1e-6]
    check(bool(bottom) and max(math.hypot(p.x, p.z) for p in bottom) <= F["stemRadius"], "stem starts on the origin, within stemRadius")
    for key in head_keys:
        if key not in parts:
            continue
        pts = layout_points(parts[key])
        worst = max((p - c).length for p in pts)
        check(worst <= R + 1e-6, f"{key} inside the head guide (farthest {worst / R:.3f} × headRadius)")
        top = max(p.y for p in pts) - S
        check(top <= H + 1e-6, f"{key} no higher than headHeight over the head base ({top / H:.2f} × headHeight)")
    head = layout_points(parts["petals"])
    head_low = min(p.y for p in head)
    check(head_low >= S - 1e-6, f"petals start at or above the head base ({(head_low - S) * 1000:.1f} mm)")
    width = 2 * max(math.hypot(p.x, p.z) for p in head)
    lo, hi = width_range
    check(lo <= width / (2 * R) <= hi, f"head {width / (2 * R):.2f} × 2·headRadius wide ({lo}–{hi})")
    if "leaves" in parts:
        leaves = [p for p in layout_points(parts["leaves"]) if p.y < S - 0.004]  # the blades, not sepals
        for side, at in zip(("left", "right"), F["modelLeafBase"]):
            pick = [p for p in leaves if (p.x < 0) == (side == "left")]
            lo_y = min(p.y for p in pick)
            check(abs(lo_y - at * S) <= 0.003, f"{side} leaf grows from {lo_y / S:.2f} × stemLength (modelLeafBase {at})")
        groups = leaf_tip_groups(F, o, parts["leaves"])
        blades = [p for g in groups for p in g]
        reach = max(math.hypot(p.x, p.z) for p in blades)
        LR, LH = F.get("leafHeadRadius", R), F.get("leafHeadHeight", H)  # the shared sizes
        check(reach <= o["leaf_reach_max"] * LR, f"leaves reach {reach / LR:.2f} × headRadius from the stem axis (<= {o['leaf_reach_max']})")
        tips = [max(p.y for p in pts) for pts in groups]
        for side, tip in zip(("left", "right"), tips):
            check(tip - S <= o["leaf_tip_max"] * LH, f"{side} leaf tip {(tip - S) * 1000:.0f} mm over the head base (<= {o['leaf_tip_max'] * LH * 1000:.0f})")
        # Leaves off the petals: no leaf vertex inside or touching the petal shells.
        tree = bvh_of(parts["petals"])
        near = min(
            (tree.find_nearest(to_bl(p))[3] for p in blades),
            default=1.0,
        )
        check(near >= o.get("leaf_clear", 0.1) * R, f"leaves clear of the petals (closest {near * 1000:.1f} mm)")


def leaf_tip_groups(F, o, leaves_obj):
    """The two blades' vertices, split by side (left blade at -x, right at +x), away from the stem
    axis and under the head (so sepals or bracts round the head base do not count as tips)."""
    S = F["stemLength"]
    pts = [p for p in layout_points(leaves_obj) if p.y < S + o["leaf_tip_max"] * F.get("leafHeadHeight", F["headHeight"]) + 0.03 and math.hypot(p.x, p.z) > 1.2 * F["stemRadius"]]
    left = [p for p in pts if p.x < 0 and p.y < S + 0.04]
    right = [p for p in pts if p.x >= 0 and p.y < S + 0.04]
    return [g for g in (left, right) if g]


def overlaps(trees):
    return [(a, b) for a in range(len(trees)) for b in range(a + 1, len(trees)) if trees[a].overlap(trees[b])]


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


def in_bouquet(layout, parts):
    """The model placed in every spot as the web does (stemPose: +Y turned onto stemDirection after
    `spin` round the stem): the deepest any vertex under the mouth edge runs through the paper wall,
    and which part it is. `parts` = {name: object}. Returns (rows, worst mm)."""
    up = Vector((0.0, 1.0, 0.0))
    pts = [(name, p) for name, ob in parts.items() for p in layout_points(ob)]
    rows, worst = [], 0.0
    for size in ("large", "small"):
        L = layout[size]
        for spot, h in L["heads"].items():
            d = Vector((h["stemDirection"]["x"], h["stemDirection"]["y"], h["stemDirection"]["z"]))
            q = up.rotation_difference(d) @ Quaternion(up, h["spin"])
            bottom = Vector((h["stemBottom"]["x"], h["stemBottom"]["y"], h["stemBottom"]["z"]))
            pierce, who = 0.0, ""
            for name, p in pts:
                w = bottom + q @ p
                a = math.atan2(w.x, w.z)
                if w.y < mouth_height(L, a):
                    depth = math.hypot(w.x, w.z) - inner_radius(L, w.y, a)
                    if depth > pierce:
                        pierce, who = depth, name
            worst = max(worst, pierce)
            rows.append(f"{size:5} {spot:9} " + (f"through the wall {pierce * 1000:.1f} mm ({who})" if pierce > 0 else "inside the paper"))
    return rows, worst


# ---------------------------------------------------------------- file + viewport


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


def open_flowers_file(discard=False):
    """Work in assets/blender/flowers.blend, never on top of another .blend (wrap.blend)."""
    path = os.path.join(root_dir(), "assets", "blender", "flowers.blend")
    current = os.path.normcase(os.path.abspath(bpy.data.filepath)) if bpy.data.filepath else ""
    if current == os.path.normcase(os.path.abspath(path)) or (not current and not bpy.data.is_dirty):
        return path  # flowers.blend, or a fresh session: build here
    if bpy.data.is_dirty and not discard:
        raise RuntimeError(f"{bpy.data.filepath or 'the open file'} has unsaved changes: save it first")
    if os.path.exists(path):
        bpy.ops.wm.open_mainfile(filepath=path)
    else:
        bpy.ops.wm.read_homefile(use_empty=True)
    return path
