"""
STELLALAB.DEV - Pillar 01 (Spectrum) still life validator and Draco .glb exporter.
Opens assets_src/spectrum/still_life.blend, checks the contract (names, unit scale, material and triangle budget)
and exports public/models/spectrum/still_life.glb. Run: npm run export:spectrum
"""

import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import validate_scale_unit  # noqa: E402
from export_robotic_glb import REPO_ROOT, export_selected_glb, select_hierarchies  # noqa: E402

BLEND = os.path.join(REPO_ROOT, "assets_src", "spectrum", "still_life.blend")
GLB = os.path.join(REPO_ROOT, "public", "models", "spectrum", "still_life.glb")
REQUIRED = ("Still_Root", "Cloth_Metamer_A", "Cloth_Metamer_B", "Chart_Face", "Vase_Glazed", "Cup_Brass")
TRI_BUDGET = 150_000
MATERIAL_BUDGET = 12


def export():
    if not os.path.exists(BLEND):
        raise FileNotFoundError(f"Missing {BLEND}. Run build_spectrum_still_life.py first.")
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    for name in REQUIRED:
        obj = bpy.data.objects.get(name)
        if obj is None:
            raise ValueError(f"Missing required object '{name}'")
        validate_scale_unit(obj)
    root = bpy.data.objects["Still_Root"]
    select_hierarchies([root])
    used = {slot.material.name for o in bpy.context.selected_objects if o.type == "MESH" for slot in o.material_slots if slot.material}
    if len(used) > MATERIAL_BUDGET:
        print(f"  [WARN] {len(used)} materials exceed the budget of {MATERIAL_BUDGET}")
    a, b = (bpy.data.objects[n].active_material.node_tree.nodes for n in ("Cloth_Metamer_A", "Cloth_Metamer_B"))
    colour = lambda nodes: tuple(round(v, 6) for v in next(n for n in nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value)
    if colour(a) != colour(b):
        raise ValueError("The two metamer cloths must share the same sRGB base colour")
    export_selected_glb(GLB, TRI_BUDGET)
    print(f"  materials used: {len(used)}")


if __name__ == "__main__":
    try:
        export()
    except Exception as exc:
        print(f"[export_spectrum_glb] ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
