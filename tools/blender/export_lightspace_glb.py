"""
STELLALAB.DEV — Pillar 01 (Lightspace Duplex Penthouse) Validator & Draco .glb Exporter
Opens assets_src/lightspace/penthouse.blend, validates Outliner contracts
(6-zone LM_* objects, Ceiling, NoLM_*, Collider_* proxies, unit scales, dual UV channels),
and exports Draco-compressed .glb into public/models/lightspace/penthouse.glb.

Run headless via:
  npm run export:lightspace
"""

import os
import sys
import bpy

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC_DIR = os.path.join(REPO_ROOT, "assets_src", "lightspace")
PUB_DIR = os.path.join(REPO_ROOT, "public", "models", "lightspace")

LM_OBJECTS = (
    "LM_struct1_Main",
    "LM_struct2_Main",
    "Ceiling",
    "LM_living_Main",
    "LM_kitchen_Main",
    "LM_bed1_Main",
    "LM_circ_Main",
)
NOLM_OBJECTS = ("NoLM_Glass", "NoLM_Metals", "NoLM_Emissive")
COLLIDER_OBJECTS = ("Collider_Floor", "Collider_Walls")
CITY_ENV_OBJECTS = (
    "Host_Tower_Body",
    "Host_Rooftop_Deck",
    "City_Ground_Plane",
    "City_Roads",
    "City_Midrise_Blocks",
    "City_Highrise_Towers",
)
PENTHOUSE_TRI_BUDGET = 650_000
COLLIDER_TRI_BUDGET = 500
CITY_ENV_TRI_BUDGET = 40_000


def unhide_all_view_layer_collections(layer_col=None):
    """Temporarily include & unhide all View Layer collections in memory so hidden artist collections never break export."""
    lc = layer_col or bpy.context.view_layer.layer_collection
    lc.exclude = False
    lc.hide_viewport = False
    lc.collection.hide_viewport = False
    for child in lc.children:
        unhide_all_view_layer_collections(child)


def select_hierarchy(root_obj):
    unhide_all_view_layer_collections()
    bpy.ops.object.select_all(action="DESELECT")
    stack = [root_obj]
    count = 0
    while stack:
        obj = stack.pop()
        obj.hide_viewport = False
        obj.hide_set(False)
        obj.select_set(True)
        count += 1
        stack.extend(obj.children)
    bpy.context.view_layer.objects.active = root_obj
    return count


def validate_scale_unit(obj):
    sx, sy, sz = obj.scale
    if max(abs(sx - 1.0), abs(sy - 1.0), abs(sz - 1.0)) > 1e-4:
        raise ValueError(f"Object '{obj.name}' has non-unit scale ({sx:.3f}, {sy:.3f}, {sz:.3f}). Apply Scale (Ctrl+A) first.")


def count_tris(objects):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total = 0
    for obj in objects:
        if obj.type != "MESH":
            continue
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
        eval_obj.to_mesh_clear()
    return total


def export_penthouse():
    blend_path = os.path.join(SRC_DIR, "penthouse.blend")
    if not os.path.exists(blend_path):
        raise FileNotFoundError(f"Missing {blend_path}. Run `npm run build:lightspace` first.")
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    print(f"[export_lightspace_glb] Validating & exporting penthouse from {blend_path}")

    root = bpy.data.objects.get("Penthouse_Root")
    if root is None:
        raise ValueError("Missing required Empty 'Penthouse_Root' in penthouse.blend")
    validate_scale_unit(root)

    for name in LM_OBJECTS + NOLM_OBJECTS + COLLIDER_OBJECTS:
        obj = bpy.data.objects.get(name)
        if obj is None:
            raise ValueError(f"Missing required contract object '{name}' in penthouse.blend")
        validate_scale_unit(obj)
        if obj.type != "MESH":
            raise ValueError(f"Contract object '{name}' must be a MESH, got {obj.type}.")

    for name in LM_OBJECTS:
        uv_names = [uv.name for uv in bpy.data.objects[name].data.uv_layers]
        if len(uv_names) < 2 or uv_names[0] != "UVMap" or uv_names[1] != "LightmapUV":
            raise ValueError(
                f"Lightmapped mesh '{name}' must have UV layers ['UVMap', 'LightmapUV'] in order, got {uv_names}."
            )

    collider_tris = count_tris([bpy.data.objects[n] for n in COLLIDER_OBJECTS])
    if collider_tris > COLLIDER_TRI_BUDGET:
        print(f"  [WARN] Collider triangle count {collider_tris:,} exceeds recommended budget ({COLLIDER_TRI_BUDGET:,} tris)!")

    select_hierarchy(root)
    total_tris = count_tris(bpy.context.selected_objects)

    out_path = os.path.join(PUB_DIR, "penthouse.glb")
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(
        f"  -> Exported {os.path.relpath(out_path, REPO_ROOT)} "
        f"({size_kb:.1f} KB, {total_tris:,} tris / budget {PENTHOUSE_TRI_BUDGET:,}, colliders {collider_tris:,} tris)"
    )
    if total_tris > PENTHOUSE_TRI_BUDGET:
        print(f"  [WARN] Triangle count {total_tris:,} exceeds recommended budget ({PENTHOUSE_TRI_BUDGET:,} tris)!")


def export_city_env():
    blend_path = os.path.join(SRC_DIR, "city_env.blend")
    if not os.path.exists(blend_path):
        raise FileNotFoundError(f"Missing {blend_path}. Run `npm run build:lightspace` first.")
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    print(f"[export_lightspace_glb] Validating & exporting city_env from {blend_path}")

    root = bpy.data.objects.get("CityEnv_Root")
    if root is None:
        raise ValueError("Missing required Empty 'CityEnv_Root' in city_env.blend")
    validate_scale_unit(root)

    for name in CITY_ENV_OBJECTS:
        obj = bpy.data.objects.get(name)
        if obj is None:
            raise ValueError(f"Missing required city_env object '{name}' in city_env.blend")
        validate_scale_unit(obj)
        if obj.type != "MESH":
            raise ValueError(f"City env object '{name}' must be a MESH, got {obj.type}.")

    select_hierarchy(root)
    total_tris = count_tris(bpy.context.selected_objects)

    out_path = os.path.join(PUB_DIR, "city_env.glb")
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(
        f"  -> Exported {os.path.relpath(out_path, REPO_ROOT)} "
        f"({size_kb:.1f} KB, {total_tris:,} tris / budget {CITY_ENV_TRI_BUDGET:,})"
    )
    if total_tris > CITY_ENV_TRI_BUDGET:
        print(f"  [WARN] City env triangle count {total_tris:,} exceeds recommended budget ({CITY_ENV_TRI_BUDGET:,} tris)!")


if __name__ == "__main__":
    try:
        export_penthouse()
        export_city_env()
        print("[export_lightspace_glb] All Pillar 01 .glb assets validated & exported cleanly.")
    except Exception as exc:
        print(f"[export_lightspace_glb] ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
