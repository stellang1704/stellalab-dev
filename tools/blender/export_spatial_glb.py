"""
STELLALAB.DEV — Pillar 02 (Spatial Imaging) Validator & Draco .glb Exporter
Opens the artist-editable .blend sources in assets_src/spatial/, validates required
Outliner contracts (names, scales, physical pivots), and exports compressed .glb files
into public/models/spatial/:
  - sector_fr.glb, sector_fi.glb, sector_jp.glb, sector_be.glb
  - drone.glb

Run headless via:
  "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" --background --python tools/blender/export_spatial_glb.py
"""

import os
import sys
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import validate_scale_unit  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC_DIR = os.path.join(REPO_ROOT, "assets_src", "spatial")
PUB_DIR = os.path.join(REPO_ROOT, "public", "models", "spatial")

VALID_LAYER_PREFIXES = ("Plinth_", "Terrain_", "Water_", "Struct_", "Landmark_", "Util_", "Callout_", "Anim_")
SECTORS = [
    ("Sector_FR", "sector_fr.glb"),
    ("Sector_FI", "sector_fi.glb"),
    ("Sector_JP", "sector_jp.glb"),
    ("Sector_BE", "sector_be.glb"),
]
DRONE_REQUIRED = ("Drone_Root", "Drone_Body", "Rotor_FL", "Rotor_FR", "Rotor_RL", "Rotor_RR", "Gimbal_Yaw", "Gimbal_Pitch")


def unhide_all_collections(layer_col=None):
    """Ensure every collection is included & visible in the headless view layer so selection never fails."""
    lc = layer_col or bpy.context.view_layer.layer_collection
    lc.exclude = False
    lc.hide_viewport = False
    lc.collection.hide_viewport = False
    for child in lc.children:
        unhide_all_collections(child)


def select_hierarchy(root_obj):
    unhide_all_collections()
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


def count_hierarchy_tris(root_obj):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total = 0
    stack = [root_obj]
    while stack:
        obj = stack.pop()
        if obj.type == "MESH":
            eval_obj = obj.evaluated_get(depsgraph)
            mesh = eval_obj.to_mesh()
            mesh.calc_loop_triangles()
            total += len(mesh.loop_triangles)
            eval_obj.to_mesh_clear()
        stack.extend(obj.children)
    return total


def export_selected_glb(out_path, tris=0, max_tris=None, animations=False, position_bits=16):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials="NONE",
        export_animations=animations,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        # The default 14 bits round a 73 m map to 4 mm steps, which merges faces kept apart against z-fighting.
        export_draco_position_quantization=position_bits,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    warn = f" [WARN: exceeds {max_tris:,} tris budget!]" if max_tris and tris > max_tris else ""
    print(f"  -> Exported {os.path.relpath(out_path, REPO_ROOT)} ({size_kb:.1f} KB, {tris:,} tris){warn}")


def export_dioramas():
    blend_path = os.path.join(SRC_DIR, "spatial_dioramas.blend")
    if not os.path.exists(blend_path):
        raise FileNotFoundError(f"Missing {blend_path}. Run build_spatial_dioramas.py first.")
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    print(f"[export_spatial_glb] Validating & exporting dioramas from {blend_path}")

    for root_name, glb_name in SECTORS:
        root = bpy.data.objects.get(root_name)
        if root is None:
            raise ValueError(f"Missing required sector Empty '{root_name}' in spatial_dioramas.blend")
        validate_scale_unit(root)
        children = list(root.children)
        if not children:
            raise ValueError(f"Sector '{root_name}' has no child meshes.")
        for child in children:
            validate_scale_unit(child)
            if not child.name.startswith(VALID_LAYER_PREFIXES):
                print(f"  [WARN] '{child.name}' under '{root_name}' does not match standard prefix {VALID_LAYER_PREFIXES}")
        select_hierarchy(root)
        export_selected_glb(os.path.join(PUB_DIR, glb_name), tris=count_hierarchy_tris(root), max_tris=35000, animations=True)


def export_drone():
    blend_path = os.path.join(SRC_DIR, "drone_v2.blend")
    if not os.path.exists(blend_path):
        raise FileNotFoundError(f"Missing {blend_path}.")
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    print(f"[export_spatial_glb] Validating & exporting drone from {blend_path}")
    unhide_all_collections()

    for req in DRONE_REQUIRED:
        obj = bpy.data.objects.get(req)
        if obj is None:
            raise ValueError(f"Missing required drone node '{req}' in drone.blend")
        validate_scale_unit(obj)

    # Verify rotors & gimbal have non-zero physical offsets (pivots not reset to 0,0,0)
    for pivot_name in ("Rotor_FL", "Rotor_FR", "Rotor_RL", "Rotor_RR", "Gimbal_Yaw", "Gimbal_Pitch"):
        obj = bpy.data.objects[pivot_name]
        if obj.location.length < 1e-4:
            raise ValueError(f"Drone pivot '{pivot_name}' is at (0,0,0) — keep its origin at its physical rotation axis!")

    root = bpy.data.objects["Drone_Root"]
    select_hierarchy(root)
    export_selected_glb(os.path.join(PUB_DIR, "drone.glb"), tris=count_hierarchy_tris(root), max_tris=60000, position_bits=14)


if __name__ == "__main__":
    try:
        export_dioramas()
        export_drone()
        print("[export_spatial_glb] All Pillar 02 .glb assets validated & exported cleanly.")
    except Exception as exc:
        print(f"[export_spatial_glb] ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
