"""The cloud the bouquet stands on (docs/SPEC.md §6–7, M6.4; refs docs/design/refs/cloud-1..5.png).

Run inside Blender (the MCP's execute-code tool, or `blender -b --python`):

    BB_ROOT = r"D:/Coding/bloom-builder"
    exec(open(BB_ROOT + "/assets/blender/scripts/build_cloud.py").read())

A cluster of coarse low-poly spheres (bmesh icospheres of 80–320 faces) of different sizes made into
one lump: the big one in the middle, smaller ones peeking out at the sides and one over the back.
The top is cut flat round the middle so the bouquet stands on it. Faceted style (DESIGN.md §7):
big uneven triangles, every vertex nudged by a seeded random amount.

Model contract (apps/web/components/builder/scene/CloudModel.tsx):
  - Y-up, origin = the middle of the flat top (where the bottom of the bouquet stands);
  - one material, `Cloud` (recoloured on the web from sceneColors.pedestalTop);
  - COLOR_0 = baked AO remapped to AO_LO..1, flat shading, no normals or UVs;
  - at most 1,500 triangles and 80 KB (pnpm models:check).

Re-runnable: rebuilds the `cloud` collection and saves assets/blender/cloud.blend. Then export
with assets/blender/export.py, `pnpm models:compress` and `pnpm models:check`.
"""

import math
import os
import random

import bmesh
import bpy
from mathutils import Vector

COLOUR = "#fdfaf5"  # sceneColors.pedestalTop (packages/shared/src/theme.ts)
AO_LO, AO_CURVE = 0.72, 1.3
TRI_BUDGET = 1500

OPTS = {
    "seed": 5,
    # (centre x, y, z, radius, bmesh subdivisions (2 = 80, 3 = 320 faces), flatten): layout space (x, y-up, z-front), metres of
    # the scene. `flatten`: cut at the flat top (y = 0) or not (the one peeking over the back).
    "puffs": (
        # The big middle one, sunk so only a small cap (about 4 cm across) is cut flat: the stand.
        (0.0, -0.064, 0.0, 0.086, 3, True),
        (-0.104, -0.07, 0.014, 0.064, 3, True),  # left
        (0.1, -0.066, -0.012, 0.068, 3, True),  # right
        (0.058, -0.04, -0.068, 0.052, 2, False),  # peeking over the back right
        (-0.056, -0.088, 0.07, 0.048, 2, True),  # front left, low
        (0.06, -0.092, 0.06, 0.044, 2, True),  # front right, low
    ),
    "squash": 0.88,  # every puff a little flatter than round
    "jitter": 0.07,  # vertices move up to this × radius
    "stand": 0.0,  # height of the flat top
}


def root_dir():
    given = globals().get("BB_ROOT")
    if given:
        return given
    here = os.path.dirname(os.path.abspath(__file__))  # noqa: F821 (set when run as a file)
    return os.path.normpath(os.path.join(here, "..", "..", ".."))


def to_bl(v):
    """Layout (x, y-up, z-front) → Blender (x, -z, y)."""
    return Vector((v[0], -v[2], v[1]))


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def get_mat():
    mat = bpy.data.materials.get("Cloud") or bpy.data.materials.new("Cloud")
    mat.use_nodes = True
    mat.use_backface_culling = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    rgb = [int(COLOUR[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    base = (*[srgb_to_linear(c) for c in rgb], 1.0)
    bsdf.inputs["Base Color"].default_value = base
    bsdf.inputs["Roughness"].default_value = 0.95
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


def build(o, coll, mat):
    rng = random.Random(o["seed"])
    bm = bmesh.new()
    for x, y, z, r, subdiv, flatten in o["puffs"]:
        part = bmesh.new()
        bmesh.ops.create_icosphere(part, subdivisions=subdiv, radius=1.0)
        for v in part.verts:
            # Uneven facets: every vertex moves in and out (and a little sideways) by its own amount.
            k = 1 + o["jitter"] * rng.uniform(-1, 1)
            p = Vector((v.co.x, v.co.z, -v.co.y)) * k  # unit sphere in layout axes
            p.y *= o["squash"]
            p = Vector((x, y, z)) + p * r
            if flatten:
                p.y = min(p.y, o["stand"])
            v.co = to_bl(p)
        mesh = bpy.data.meshes.new("tmp")
        part.to_mesh(mesh)
        part.free()
        bm.from_mesh(mesh)
        bpy.data.meshes.remove(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    # Flattened caps leave slivers: dissolve degenerate faces, then triangulate.
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("cloud")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    me.polygons.foreach_set("use_smooth", [False] * len(me.polygons))
    obj = bpy.data.objects.new("cloud", me)
    coll.objects.link(obj)
    return obj


def bake_ao(obj, distance):
    scene = bpy.context.scene
    prev = scene.render.engine
    try:
        scene.render.engine = "CYCLES"
    except TypeError as e:
        raise RuntimeError(f"Cycles is needed for the AO bake: {e}")
    scene.cycles.samples = 64
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.light_settings.distance = distance
    hidden = {}
    for ob in scene.objects:
        if ob is not obj:
            hidden[ob.name] = ob.hide_render
            ob.hide_render = True
    me = obj.data
    attr = me.color_attributes.get("Col") or me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    for ob in list(bpy.context.view_layer.objects):
        if ob is not None:
            ob.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    finally:
        for name, value in hidden.items():
            scene.objects[name].hide_render = value
        scene.render.engine = prev
    cols = [0.0] * (len(attr.data) * 4)
    attr.data.foreach_get("color", cols)
    for i in range(0, len(cols), 4):
        for c in range(3):
            cols[i + c] = AO_LO + (1 - AO_LO) * cols[i + c] ** AO_CURVE
        cols[i + 3] = 1.0
    attr.data.foreach_set("color", cols)


def validate(obj, o):
    ok = True

    def check(cond, msg):
        nonlocal ok
        ok &= bool(cond)
        print(("PASS " if cond else "FAIL ") + msg)

    me = obj.data
    me.calc_loop_triangles()
    tris = len(me.loop_triangles)
    check(tris <= TRI_BUDGET, f"{tris} triangles <= {TRI_BUDGET}")
    pts = [Vector((v.co.x, v.co.z, -v.co.y)) for v in me.vertices]
    top = max(p.y for p in pts)
    lo = min(p.y for p in pts)
    w = max(p.x for p in pts) - min(p.x for p in pts)
    d = max(p.z for p in pts) - min(p.z for p in pts)
    print(f"INFO size {w:.3f} wide × {d:.3f} deep × {top - lo:.3f} tall (top {top:.3f}, bottom {lo:.3f})")
    # The stand: every point within 4 cm of the middle axis is at most 1 mm under the top plane.
    stand = [p for p in pts if math.hypot(p.x, p.z) < 0.04 and p.y > -0.02]
    flat = max(abs(p.y - o["stand"]) for p in stand) if stand else 1.0
    check(stand and flat < 0.001, f"flat stand round the middle ({len(stand)} points, off {flat * 1000:.2f} mm)")
    check(abs(max(p.y for p in pts if math.hypot(p.x, p.z) < 0.03)) < 1e-4, "origin = middle of the flat top")
    names = [m.name for m in me.materials]
    check(names == ["Cloud"], f"materials {names}")
    check("Col" in me.color_attributes, "AO in the colour attribute")
    return ok


def main():
    path = os.path.join(root_dir(), "assets", "blender", "cloud.blend")
    current = os.path.normcase(os.path.abspath(bpy.data.filepath)) if bpy.data.filepath else ""
    if current != os.path.normcase(os.path.abspath(path)) and (current or bpy.data.is_dirty):
        if bpy.data.is_dirty and not globals().get("BB_DISCARD"):
            raise RuntimeError(f"{bpy.data.filepath or 'the open file'} has unsaved changes: save it first")
        if os.path.exists(path):
            bpy.ops.wm.open_mainfile(filepath=path)
        else:
            bpy.ops.wm.read_homefile(use_empty=True)
        print("OPENED", path, "- run the script again to build")
        return None
    o = OPTS
    coll = fresh_collection("cloud")
    obj = build(o, coll, get_mat())
    bake_ao(obj, 0.05)
    ok = validate(obj, o)
    print("ALL PASS" if ok else "SOME FAIL")
    if globals().get("BB_SAVE", True):
        bpy.ops.wm.save_as_mainfile(filepath=path)
        print("saved", path)
    return ok


main()
