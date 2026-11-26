"""
STELLALAB.DEV — Pillar 03 (Articulated Robotic Arm) Validator & Draco .glb Exporter
Opens the artist-editable .blend sources in assets_src/robotic/, validates required
Outliner contracts (ARM_SPEC pivot origins, unit scales, Shell_/Gear_/Core_/Gripper_ prefixes),
and exports Draco-compressed .glb files into public/models/robotic/:
  - robotic_arm.glb
  - workcell.glb

Run headless via:
  npm run export:robotic
"""

import os
import sys
import bpy

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC_DIR = os.path.join(REPO_ROOT, "assets_src", "robotic")
PUB_DIR = os.path.join(REPO_ROOT, "public", "models", "robotic")

VALID_PART_PREFIXES = ("Shell_", "Gear_", "Core_", "Gripper_")
ARM_PARTS = [
    ("Part_BaseStatic", (0.0, 0.0, 0.00)),
    ("Part_J0_BaseYaw", (0.0, 0.0, 0.20)),
    ("Part_J1_Shoulder", (0.0, 0.0, 0.55)),
    ("Part_J2_Elbow", (0.0, 0.0, 1.45)),
    ("Part_J3_Wrist", (0.0, 0.0, 2.20)),
]
WORKCELL_REQUIRED = ("Workcell_Root", "Table_Optical_Breadboard", "Station_Reach", "Station_Pick", "Station_Inspect")
ARM_TRI_BUDGET = 80_000
WORKCELL_TRI_BUDGET = 25_000


def unhide_all_view_layer_collections(layer_col=None):
    """Temporarily include & unhide all View Layer collections in memory so hidden artist collections never break export."""
    if layer_col is None:
        layer_col = bpy.context.view_layer.layer_collection
    layer_col.exclude = False
    layer_col.hide_viewport = False
    layer_col.collection.hide_viewport = False
    for child in layer_col.children:
        unhide_all_view_layer_collections(child)


def select_hierarchies(roots):
    unhide_all_view_layer_collections()
    bpy.ops.object.select_all(action="DESELECT")
    stack = list(roots)
    count = 0
    while stack:
        obj = stack.pop()
        obj.hide_viewport = False
        obj.hide_set(False)
        obj.select_set(True)
        count += 1
        stack.extend(obj.children)
    if roots:
        bpy.context.view_layer.objects.active = roots[0]
    return count


def count_selected_triangles():
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total = 0
    for obj in bpy.context.selected_objects:
        if obj.type != "MESH":
            continue
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
        eval_obj.to_mesh_clear()
    return total


def validate_scale_unit(obj):
    sx, sy, sz = obj.scale
    if max(abs(sx - 1.0), abs(sy - 1.0), abs(sz - 1.0)) > 1e-4:
        raise ValueError(
            f"Object '{obj.name}' has non-unit scale ({sx:.3f}, {sy:.3f}, {sz:.3f}). Apply Scale (Ctrl+A) first."
        )


def export_selected_glb(out_path, tri_budget):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    tris = count_selected_triangles()
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"  -> Exported {os.path.relpath(out_path, REPO_ROOT)} ({size_kb:.1f} KB, {tris:,} tris / budget {tri_budget:,})")
    if tris > tri_budget:
        print(f"  [WARN] Triangle count {tris:,} exceeds recommended budget ({tri_budget:,} tris)!")


def export_robotic_arm():
    blend_path = os.path.join(SRC_DIR, "robotic_arm.blend")
    if not os.path.exists(blend_path):
        raise FileNotFoundError(f"Missing {blend_path}. Run `npm run build:robotic` first.")
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    print(f"[export_robotic_glb] Validating & exporting robotic arm from {blend_path}")

    roots = []
    for part_name, expected_loc in ARM_PARTS:
        obj = bpy.data.objects.get(part_name)
        if obj is None:
            raise ValueError(f"Missing required Empty '{part_name}' in robotic_arm.blend")
        validate_scale_unit(obj)
        dx = abs(obj.location.x - expected_loc[0])
        dy = abs(obj.location.y - expected_loc[1])
        dz = abs(obj.location.z - expected_loc[2])
        if max(dx, dy, dz) > 1e-4:
            raise ValueError(
                f"Pivot '{part_name}' at ({obj.location.x:.4f}, {obj.location.y:.4f}, {obj.location.z:.4f}) "
                f"does not match ARM_SPEC {expected_loc}."
            )
        if not obj.children:
            raise ValueError(f"Part '{part_name}' has no child meshes.")
        for child in obj.children:
            validate_scale_unit(child)
            if child.type == "MESH" and not child.name.startswith(VALID_PART_PREFIXES):
                print(
                    f"  [WARN] '{child.name}' under '{part_name}' does not match standard prefix {VALID_PART_PREFIXES}"
                )
        roots.append(obj)

    for jaw in ("Gripper_L", "Gripper_R"):
        if bpy.data.objects.get(jaw) is None:
            raise ValueError(f"Missing required gripper jaw '{jaw}' under Part_J3_Wrist.")

    select_hierarchies(roots)
    export_selected_glb(os.path.join(PUB_DIR, "robotic_arm.glb"), ARM_TRI_BUDGET)


def export_workcell():
    blend_path = os.path.join(SRC_DIR, "workcell.blend")
    if not os.path.exists(blend_path):
        raise FileNotFoundError(f"Missing {blend_path}. Run `npm run build:robotic` first.")
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    print(f"[export_robotic_glb] Validating & exporting workcell from {blend_path}")

    for req in WORKCELL_REQUIRED:
        obj = bpy.data.objects.get(req)
        if obj is None:
            raise ValueError(f"Missing required workcell node '{req}' in workcell.blend")
        validate_scale_unit(obj)

    root = bpy.data.objects["Workcell_Root"]
    select_hierarchies([root])
    export_selected_glb(os.path.join(PUB_DIR, "workcell.glb"), WORKCELL_TRI_BUDGET)


if __name__ == "__main__":
    try:
        export_robotic_arm()
        export_workcell()
        print("[export_robotic_glb] All Pillar 03 .glb assets validated & exported cleanly.")
    except Exception as exc:
        print(f"[export_robotic_glb] ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
