"""Pictures of the flower models (M6.5), from assets/blender/flowers.blend after build_flower.py:

  - card thumbnails: apps/web/public/thumbnails/flower_<modelKey>.v<version>.webp — every flower
    the same angle (head from the front, a little above), transparent, 256 × 256 (DESIGN.md §7);
    one per catalog modelKey, the Petal in that flower's colour (rose_pink / rose_red / rose_white
    share the rose model);
  - review pack: docs/review/<branch>/models/<kind>-{front,side,top,34,close}.png.

Colours come from packages/shared/src/theme.ts (seedPalette.flowers), read here, never retyped.
Run inside Blender (the MCP's execute-code tool) with BB_ROOT set:

    BB_ROOT = r"D:/Coding/bloom-builder"
    BB_RENDER = ["thumbs", "review"]   # optional: one of them
    BB_KINDS = ["rose"]                # optional: only these models (default: all)
    BB_REVIEW_DIR = r"D:/.../after"     # optional: review pictures here instead of models/
    exec(open(BB_ROOT + "/assets/blender/scripts/render_flowers.py", encoding="utf-8").read())

Renders with EEVEE, a key light front-left above and a soft fill as in the scene (DESIGN.md §7),
Khronos PBR Neutral view transform, the baked AO (`Col`) multiplied into every material for the
picture only; materials are rebuilt afterwards exactly as build_flower.py leaves them.
"""

import math
import os
import re
import subprocess
import sys

import bpy
from mathutils import Vector


def _root():
    given = globals().get("BB_ROOT")
    if given:
        return given
    here = os.path.dirname(os.path.abspath(__file__))  # noqa: F821
    return os.path.normpath(os.path.join(here, "..", "..", ".."))


ROOT = _root()
_scripts = os.path.join(ROOT, "assets", "blender", "scripts")
if _scripts not in sys.path:
    sys.path.insert(0, _scripts)
import flower_kit as kit  # noqa: E402

kit.BB_ROOT = ROOT

# Catalog modelKey → (model kind, seedPalette.flowers key). The version is the model's.
THUMBS = {
    "tulip": ("tulip", "tulip"),
    "tulip_white": ("tulip", "tulipWhite"),
    "rose_pink": ("rose", "rosePink"),
    "rose_red": ("rose", "roseRed"),
    "rose_white": ("rose", "roseWhite"),
    "peony": ("peony", "peony"),
    "daisy": ("daisy", "daisy"),
    "hydrangea": ("hydrangea", "hydrangea"),
    "lily": ("lily", "lily"),
    "sunflower": ("sunflower", "sunflower"),
    "carnation": ("carnation", "carnation"),
    "gypsophila": ("gypsophila", "gypsophila"),
}
# The review pictures of each kind, in its first catalog colour.
REVIEW_COLOUR = {"tulip": "tulip", "rose": "rosePink", "peony": "peony", "daisy": "daisy", "hydrangea": "hydrangea", "lily": "lily", "sunflower": "sunflower", "carnation": "carnation", "gypsophila": "gypsophila"}
# Directions from the target to the eye, in the layout's space (x, y-up, z-front).
VIEWS = {"front": (0.0, 0.12, 1.0), "side": (1.0, 0.12, 0.0), "top": (0.0, 1.0, 0.001), "34": (-0.75, 0.45, 0.75)}
THUMB_VIEW = (0.0, 0.42, 1.0)


def flower_palette():
    text = open(os.path.join(ROOT, "packages", "shared", "src", "theme.ts"), encoding="utf-8").read()
    block = text[text.index("flowers: {") : text.index("papers: {")]
    return dict(re.findall(r"(\w+): '(#[0-9a-fA-F]{6})'", block))


def collections():
    """kind → (collection, version) for every flower_<kind>.v<n> in the file."""
    out = {}
    for c in bpy.data.collections:
        m = re.fullmatch(r"flower_(\w+)\.v(\d+)", c.name)
        if m:
            out[m.group(1)] = (c, int(m.group(2)))
    return out


def set_engine(scene):
    names = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    for want in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        if want in names:
            scene.render.engine = want
            return
    raise RuntimeError(f"no EEVEE among {names}")


def set_view_transform(scene):
    items = [i.identifier for i in bpy.types.ColorManagedViewSettings.bl_rna.properties["view_transform"].enum_items]
    for want in ("Khronos PBR Neutral", "Standard"):
        try:
            scene.view_settings.view_transform = want
            return want
        except TypeError:
            continue
    return items[0]


def ao_materials(objs):
    """For the picture: multiply the baked AO into every material (the web does this for all)."""
    done = set()
    for ob in objs:
        for slot in ob.material_slots:
            m = slot.material
            if not m or m.name in done:
                continue
            done.add(m.name)
            nt = m.node_tree
            bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
            if any(n.type == "VERTEX_COLOR" for n in nt.nodes):
                continue  # Petal: already multiplied
            base = tuple(bsdf.inputs["Base Color"].default_value)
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


def petal_colour(objs, hexcol):
    rgb = (*[kit.srgb_to_linear(c) for c in kit.hex_srgb(hexcol)], 1.0)
    for ob in objs:
        for slot in ob.material_slots:
            m = slot.material
            if m and m.name.startswith("Petal"):
                mix = next(n for n in m.node_tree.nodes if n.type == "MIX")
                [s for s in mix.inputs if s.type == "RGBA"][0].default_value = rgb


def restore_materials(kinds):
    """Rebuild every flower material as build_flower.py makes it (the Petal colour of each kind is
    only a Blender preview, so any palette colour will do; Leaf/Stem/Center are the fixed ones)."""
    import importlib

    for m in list(bpy.data.materials):
        role, _, kind = m.name.partition(".")
        if m.name in ("Leaf", "Stem"):
            kit.get_mat(m.name, kit.LEAF if m.name == "Leaf" else kit.STEM)
        elif role in ("Petal", "Center") and kind:
            if kind == "tulip":
                colours = {"Petal": kit.hex_srgb("#f0b58f"), "Center": kit.hex_srgb("#4a3226")}
            else:
                colours = importlib.import_module(f"flower_{kind}").COLOURS
            kit.get_mat(m.name, colours[role], recoloured=role == "Petal")


def bounds(objs):
    pts = [ob.matrix_world @ Vector(c) for ob in objs for c in ob.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return (lo + hi) / 2, (hi - lo).length / 2


def setup(scene):
    set_engine(scene)
    vt = set_view_transform(scene)
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.15
    scene.render.film_transparent = True
    scene.render.resolution_percentage = 100
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    bg = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.92, 0.92, 0.93, 1.0)
    bg.inputs["Strength"].default_value = 0.75
    rig = bpy.data.collections.get("_render_rig") or bpy.data.collections.new("_render_rig")
    if rig.name not in scene.collection.children:
        scene.collection.children.link(rig)
    for ob in list(rig.objects):
        bpy.data.objects.remove(ob, do_unlink=True)

    def sun(name, direction, energy, colour):
        light = bpy.data.lights.new(name, "SUN")
        light.energy = energy
        light.color = colour
        light.angle = math.radians(8)
        ob = bpy.data.objects.new(name, light)
        rig.objects.link(ob)
        d = kit.to_bl(direction).normalized()
        ob.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        return ob

    # The scene's key (front-left, above) and fill (right, behind, lower): DESIGN.md §7.
    sun("key", (-1.4, 1.5, 1.5), 3.2, (1.0, 0.973, 0.949))
    sun("fill", (1.6, 0.6, -1.2), 0.6, (0.945, 0.941, 0.933))
    cam_data = bpy.data.cameras.new("render_cam")
    cam_data.lens = 85
    cam = bpy.data.objects.new("render_cam", cam_data)
    rig.objects.link(cam)
    scene.camera = cam
    return rig, cam, vt


def shoot(scene, cam, objs, direction, path, size, fill=0.9):
    centre, radius = bounds(objs)
    d = kit.to_bl(direction).normalized()
    half_fov = math.atan(18 / cam.data.lens)  # 36 mm sensor
    dist = radius / math.sin(half_fov) / fill
    cam.location = centre + d * dist
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cam.data.clip_start, cam.data.clip_end = dist / 50, dist * 4
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    scene = bpy.context.scene
    want = globals().get("BB_RENDER") or ["thumbs", "review"]
    palette = flower_palette()
    found = collections()
    rig, cam, vt = setup(scene)
    print("view transform:", vt)
    branch = subprocess.run(["git", "rev-parse", "--abbrev-ref", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    review_dir = globals().get("BB_REVIEW_DIR") or os.path.join(ROOT, "docs", "review", *branch.split("/"), "models")
    kinds = globals().get("BB_KINDS")
    thumb_dir = os.path.join(ROOT, "apps", "web", "public", "thumbnails")
    os.makedirs(review_dir, exist_ok=True)
    hidden = {}
    for c in bpy.data.collections:
        if c.name.startswith(("flower_", "_guides")):
            hidden[c.name] = c.hide_render
    written = []
    try:
        for coll, _ in found.values():
            ao_materials(coll.objects)

        def only(kind):
            for name in hidden:
                bpy.data.collections[name].hide_render = not name.startswith(f"flower_{kind}.v")

        if "thumbs" in want:
            scene.render.image_settings.file_format = "WEBP"
            scene.render.image_settings.color_mode = "RGBA"
            scene.render.image_settings.quality = 90
            for key, (kind, colour) in THUMBS.items():
                if kinds and kind not in kinds:
                    continue
                coll, version = found[kind]
                only(kind)
                objs = list(coll.objects)
                petal_colour(objs, palette[colour])
                head = [o for o in objs if not o.name.endswith(("_stem", "_leaves"))]
                path = os.path.join(thumb_dir, f"flower_{key}.v{version}.webp")
                shoot(scene, cam, head, THUMB_VIEW, path, 256, fill=0.95)
                written.append(path)
        if "review" in want:
            scene.render.image_settings.file_format = "PNG"
            scene.render.image_settings.color_mode = "RGBA"
            for kind, (coll, _) in found.items():
                if kinds and kind not in kinds:
                    continue
                only(kind)
                objs = list(coll.objects)
                petal_colour(objs, palette[REVIEW_COLOUR[kind]])
                for view, d in VIEWS.items():
                    path = os.path.join(review_dir, f"{kind}-{view}.png")
                    shoot(scene, cam, objs, d, path, 720)
                    written.append(path)
                head = [o for o in objs if not o.name.endswith(("_stem", "_leaves"))]
                path = os.path.join(review_dir, f"{kind}-close.png")
                shoot(scene, cam, head, (-0.5, 0.75, 0.6), path, 900, fill=0.95)
                written.append(path)
    finally:
        for name, value in hidden.items():
            bpy.data.collections[name].hide_render = value
        for ob in list(rig.objects):
            data = ob.data
            bpy.data.objects.remove(ob, do_unlink=True)
            if isinstance(data, bpy.types.Light):
                bpy.data.lights.remove(data)
            elif isinstance(data, bpy.types.Camera):
                bpy.data.cameras.remove(data)
        bpy.data.collections.remove(rig)
        restore_materials(found)
    print(f"wrote {len(written)} pictures")
    return written


main()
