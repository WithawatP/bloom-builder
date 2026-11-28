"""Export the models in this .blend to apps/web/public/models/<collection>.glb (docs/SPEC.md §7).

Every top-level collection named `wrap_*`, `flower_*`, `filler_*` or `cloud` becomes one glTF
binary of the same name; `_guides*` and anything else is left out. Then run `pnpm models:compress` and
`pnpm models:check`.

Materials named `<Role>.<suffix>` where `<suffix>` ends the collection's name (fillers.blend:
`Leaf.fern` in `filler_fern`; flowers.blend: `Petal.rose` in `flower_rose.v1`, the `.v<n>` version
left out) are exported as plain `<Role>`, the name the scene looks for. A versioned collection
(`flower_rose.v1`) is written as `flower_rose.v1.glb` (build_flower.py VERSIONS).

Run inside Blender (the MCP's execute-code tool, with BB_ROOT set), or headless:

    blender -b assets/blender/wrap.blend --python assets/blender/export.py
    (likewise flowers.blend, fillers.blend and cloud.blend)

Settings: +Y up, modifiers applied, COLOR_0 from the active colour attribute (the baked AO), the
materials by name, no normals (three.js then shades the faces flat, as built) and no UVs.
"""

import os

import bpy

PREFIXES = ("wrap_", "flower_", "filler_", "cloud")


def root_dir():
    given = globals().get("BB_ROOT")
    if given:
        return given
    here = os.path.dirname(os.path.abspath(__file__))  # noqa: F821 (set when run as a file)
    return os.path.normpath(os.path.join(here, "..", ".."))


def layer_collection(name, lc=None):
    lc = lc or bpy.context.view_layer.layer_collection
    if lc.name == name:
        return lc
    for child in lc.children:
        found = layer_collection(name, child)
        if found:
            return found
    return None


def export_all():
    out_dir = os.path.join(root_dir(), "apps", "web", "public", "models")
    os.makedirs(out_dir, exist_ok=True)
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    written = []
    for coll in bpy.context.scene.collection.children:
        if not coll.name.startswith(PREFIXES):
            continue
        lc = layer_collection(coll.name)
        hidden = (lc.exclude, lc.hide_viewport)
        lc.exclude, lc.hide_viewport = False, False
        # flower_rose.v1 → materials Petal.rose / Center.rose (the version is not in the suffix)
        suffix = "." + coll.name.split("_", 1)[1].split(".v")[0] if "_" in coll.name else None
        renamed = []
        for ob in coll.all_objects:
            for slot in ob.material_slots:
                m = slot.material
                if suffix and m and m.name.endswith(suffix) and m not in [r for r, _ in renamed]:
                    renamed.append((m, m.name))
                    m.name = m.name[: -len(suffix)]
        try:
            # Exactly this collection's objects (selection would also pick up hidden, still
            # selected objects of other collections).
            bpy.context.view_layer.active_layer_collection = lc
            path = os.path.join(out_dir, f"{coll.name}.glb")
            bpy.ops.export_scene.gltf(
                filepath=path,
                export_format="GLB",
                use_active_collection=True,
                use_active_collection_with_nested=True,
                export_yup=True,
                export_apply=True,
                export_vertex_color="ACTIVE",
                export_all_vertex_colors=False,
                export_normals=False,
                export_texcoords=False,
                export_tangents=False,
                export_materials="EXPORT",
                export_animations=False,
                export_cameras=False,
                export_lights=False,
                export_extras=False,
            )
            written.append(path)
            print("wrote", path, os.path.getsize(path), "bytes")
        finally:
            lc.exclude, lc.hide_viewport = hidden
            for m, name in renamed:
                m.name = name
    return written


export_all()
