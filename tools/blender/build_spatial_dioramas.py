"""
Builds the Pillar 02 dioramas into assets_src/spatial/spatial_dioramas.blend.

Headless (all sectors, or the codes after `--`):
  npm run build:spatial
  blender --background --python-exit-code 1 --python tools/blender/build_spatial_dioramas.py -- BE FI

In a running Blender (MCP), with the dioramas file open:
  exec(open(path).read(), {"__file__": path, "__name__": "dioramas"}); then call build(["BE"])

The existing file is opened and only the requested sectors are rebuilt, so the window layout and
any other sector survive. A missing file is created from the user's startup.blend.
"""

import importlib
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import diorama_kit  # noqa: E402
from _common import reset_scene  # noqa: E402

BLEND = os.path.join(HERE, "..", "..", "assets_src", "spatial", "spatial_dioramas.blend")
SECTORS = ("FI", "FR", "BE", "JP")
NOTES = (
    "NOTE_01 // Poly Budget: max 35k tris per sector | No UV/Textures needed",
    "NOTE_02 // Prefixes: Plinth_ Terrain_ Water_ Struct_ Landmark_ Util_ Anim_ Callout_",
    "NOTE_03 // Footprint: 72x72m | Datum Z=0 | Apply Scale (1,1,1) | npm run export:spatial",
)


def build(codes=SECTORS):
    """Rebuilds the given sectors in the open file and returns their check results."""
    importlib.reload(diorama_kit)
    # Excluded collections are not evaluated, which would silently blind the checks.
    for layer in bpy.context.view_layer.layer_collection.children:
        layer.exclude = False
    for text in NOTES:
        diorama_kit.note(text)
    results = {}
    for code in codes:
        module = importlib.import_module(f"sector_{code.lower()}")
        results[code] = importlib.reload(module).build()
    for obj in bpy.data.objects:
        if obj.name.startswith("Callout_"):
            obj.hide_set(True)
    return results


def main():
    codes = [a.upper() for a in sys.argv[sys.argv.index("--") + 1:]] if "--" in sys.argv else list(SECTORS)
    if os.path.exists(BLEND):
        bpy.ops.wm.open_mainfile(filepath=BLEND, load_ui=True)
    else:
        reset_scene()
        codes = list(SECTORS)
    results = build(codes)
    os.makedirs(os.path.dirname(BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(BLEND))
    failed = [c for c, r in results.items() if r["problems"] or r["floating"] or r["triangles"] > diorama_kit.BUDGET]
    if failed:
        raise SystemExit(f"[build_spatial_dioramas] checks failed: {', '.join(failed)}")
    print(f"[build_spatial_dioramas] saved {os.path.abspath(BLEND)}")


if __name__ == "__main__":
    main()
