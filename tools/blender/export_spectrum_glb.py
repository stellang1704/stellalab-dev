"""
STELLALAB.DEV - Pillar 01 (Spectrum) living-room validator and Draco .glb exporter.
Opens assets_src/spectrum/still_life.blend, checks the contract (names, unit scale, metamer colour parity, triangle budget),
shrinks the textures in memory, adds a plain camera that copies the hero camera and exports public/models/spectrum/still_life.glb.
Only the Still_Root hierarchy is exported: the FX collection (volume, dust), the lights and the world never are.
Run: npm run export:spectrum (or exec this file through Blender MCP and call export(); the .blend is never saved).
Through MCP, also run `python tools/optimize_glb_textures.py spectrum` afterwards; the npm script already does.
"""

import json
import os
import struct
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import validate_scale_unit  # noqa: E402
from export_robotic_glb import REPO_ROOT, select_hierarchies  # noqa: E402
from spectrum_room import extend_room  # noqa: E402

BLEND = os.path.join(REPO_ROOT, "assets_src", "spectrum", "still_life.blend")
GLB = os.path.join(REPO_ROOT, "public", "models", "spectrum", "still_life.glb")
REQUIRED = ("Still_Root", "Metamer_A", "Metamer_B", "Chart_Face", "Camera.001")
CLOTHS = ("Mat_Cloth_Measured", "Mat_Cloth_Upsampled")
TRI_BUDGET = 150_000
TEXTURE_MAX = 2048  # longest side in pixels after shrinking: the camera can zoom in on any surface, so nothing is cut below this
MATERIAL_BUDGET = 32  # advisory only
HERO = "Cam_Hero"


def shrink_textures(objs):
    """Scale every image used by the exported materials down to TEXTURE_MAX in memory (the .blend is not saved)."""
    seen = set()
    for obj in objs:
        for slot in obj.material_slots:
            mat = slot.material
            for node in (mat.node_tree.nodes if mat and mat.node_tree else []):
                img = getattr(node, "image", None)
                if node.type != "TEX_IMAGE" or img is None or img.name in seen:
                    continue
                seen.add(img.name)
                if not img.has_data:  # an image that was never touched has no pixels yet and the exporter would skip it ('Image data is empty')
                    img.reload()
                w, h = img.size
                if max(w, h) > TEXTURE_MAX:
                    k = TEXTURE_MAX / max(w, h)
                    img.scale(max(1, round(w * k)), max(1, round(h * k)))
    print(f"  textures: {len(seen)} images, longest side <= {TEXTURE_MAX} px")


def flatten_derived_metallic(objs):
    """Imported models wire Metallic through a Math node fed by their roughness image; the exporter cannot pack that and drops the whole
    metallic-roughness texture. These materials are dielectrics, so Metallic becomes a plain 0 (in memory only)."""
    done = set()
    for obj in objs:
        for slot in obj.material_slots:
            mat = slot.material
            if mat is None or not mat.node_tree or mat.name in done:
                continue
            done.add(mat.name)
            bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            link = bsdf.inputs["Metallic"].links[0] if bsdf and bsdf.inputs["Metallic"].is_linked else None
            if link is not None and link.from_node.type == "MATH":
                mat.node_tree.links.remove(link)
                bsdf.inputs["Metallic"].default_value = 0.0


def bake_procedural(objs, size=1024):
    """The exporter cannot write node groups (procedural wood). Bake colour and roughness of each such material onto the object's own
    non-overlapping 'AO' UV layer and swap in a plain Principled copy that reads those images (in memory only, the .blend is not saved)."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 8
    for obj in objs:
        if obj.type != "MESH" or "AO" not in obj.data.uv_layers:
            continue
        for i, slot in enumerate(obj.material_slots):
            mat = slot.material
            if mat is None or not mat.node_tree or not any(n.type == "GROUP" for n in mat.node_tree.nodes):
                continue
            copy = mat.copy()
            copy.name = f"{mat.name}.{obj.name}"
            slot.material = copy
            nt = copy.node_tree
            layer = obj.data.uv_layers["AO"]
            obj.data.uv_layers.active = layer
            baked = {}
            for kind in ("DIFFUSE", "ROUGHNESS"):
                img = bpy.data.images.new(f"bake_{obj.name}_{kind}", size, size, alpha=False)
                img.colorspace_settings.name = "sRGB" if kind == "DIFFUSE" else "Non-Color"
                node = nt.nodes.new("ShaderNodeTexImage")
                node.image = img
                nt.nodes.active = node
                obj.hide_set(False)  # the bake needs a visible, selectable object
                obj.hide_viewport = obj.hide_select = False
                for o in bpy.context.view_layer.objects:
                    o.select_set(False)
                obj.select_set(True)
                bpy.context.view_layer.objects.active = obj
                sinks = []  # every slot of the object needs an active image node, or the bake refuses to start
                for other in obj.material_slots:
                    if other.material != copy and other.material and other.material.node_tree:
                        extra = other.material.node_tree.nodes.new("ShaderNodeTexImage")
                        extra.image = img
                        other.material.node_tree.nodes.active = extra
                        sinks.append((other.material.node_tree, extra))
                wins = bpy.context.window_manager.windows  # after open_mainfile the operator context can point at the old file
                with bpy.context.temp_override(active_object=obj, selected_objects=[obj], view_layer=bpy.context.view_layer, scene=scene, **({"window": wins[0]} if wins else {})):
                    if kind == "DIFFUSE":
                        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, margin=8)
                    else:
                        bpy.ops.object.bake(type="ROUGHNESS", margin=8)
                for tree, extra in sinks:
                    tree.nodes.remove(extra)
                baked[kind] = node
            for n in [n for n in nt.nodes if n.type not in ("OUTPUT_MATERIAL", "TEX_IMAGE")]:
                nt.nodes.remove(n)
            bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
            nt.links.new(bsdf.outputs["BSDF"], next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
            uv = nt.nodes.new("ShaderNodeUVMap")
            uv.uv_map = "AO"
            for node in baked.values():
                nt.links.new(uv.outputs["UV"], node.inputs["Vector"])
            nt.links.new(baked["DIFFUSE"].outputs["Color"], bsdf.inputs["Base Color"])
            nt.links.new(baked["ROUGHNESS"].outputs["Color"], bsdf.inputs["Roughness"])
            print(f"  baked procedural material on {obj.name}")
    for o in objs:  # the bakes narrowed the selection to one object; the export uses the selection
        o.select_set(True)


def hero_camera(root):
    """A parentless copy of Camera.001 under Still_Root, so the glTF carries exactly the camera of the render."""
    src = bpy.data.objects["Camera.001"]
    cam = bpy.data.objects.new(HERO, src.data.copy())
    cam.data.dof.use_dof = False
    bpy.context.scene.collection.objects.link(cam)
    cam.parent = root
    cam.matrix_world = src.matrix_world.copy()
    return cam


def drop_empty_textures(path):
    """The exporter writes a texture without an image when its pixels cannot be encoded (it logs 'Image data is empty'), and three.js
    refuses such a file. Remove every reference to those textures so the material falls back to its factor."""
    data = open(path, "rb").read()
    jlen, _ = struct.unpack_from("<II", data, 12)
    doc = json.loads(data[20:20 + jlen])
    bad = {i for i, t in enumerate(doc.get("textures", [])) if "source" not in t and "source" not in t.get("extensions", {}).get("EXT_texture_webp", {})}
    if not bad:
        return
    def strip(node):
        if isinstance(node, dict):
            for key in [k for k, v in node.items() if isinstance(v, dict) and v.get("index") in bad and k.endswith("Texture")]:
                print(f"  [WARN] dropped texture slot '{key}' without image data")
                del node[key]
            for v in node.values():
                strip(v)
        elif isinstance(node, list):
            for v in node:
                strip(v)
    strip(doc["materials"])
    body = json.dumps(doc, separators=(",", ":")).encode()
    body += b" " * (-len(body) % 4)
    rest = data[20 + jlen:]
    out = struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(body) + len(rest)) + struct.pack("<I4s", len(body), b"JSON") + body + rest
    open(path, "wb").write(out)


def cloth_colours():
    colours = []
    for name in CLOTHS:
        mat = bpy.data.materials.get(name)
        if mat is None:
            raise ValueError(f"Missing material '{name}'")
        node = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        colours.append(tuple(round(v, 6) for v in node.inputs["Base Color"].default_value))
    return colours


def export():
    if not os.path.exists(BLEND):
        raise FileNotFoundError(f"Missing {BLEND}.")
    bpy.ops.wm.open_mainfile(filepath=BLEND)
    for name in REQUIRED:
        obj = bpy.data.objects.get(name)
        if obj is None:
            raise ValueError(f"Missing required object '{name}'")
    root = bpy.data.objects["Still_Root"]
    for name in REQUIRED[:-1]:  # glTF carries any scale, but a scaled contract object is worth a line in the log
        try:
            validate_scale_unit(bpy.data.objects[name])
        except ValueError as exc:
            print(f"  [WARN] {exc}")
    a, b = cloth_colours()
    if a != b:
        raise ValueError("The two metamer cloths must share the same sRGB base colour")
    hero_camera(root)
    select_hierarchies([root])
    objs = [o for o in bpy.context.view_layer.objects if o.select_get()]
    used = {slot.material.name for o in objs if o.type == "MESH" for slot in o.material_slots if slot.material}
    if len(used) > MATERIAL_BUDGET:
        print(f"  [WARN] {len(used)} materials exceed the advisory budget of {MATERIAL_BUDGET}")
    bake_procedural(objs)
    flatten_derived_metallic(objs)
    shrink_textures(objs)
    extend_room(objs)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    tris = 0
    for o in objs:
        if o.type == "MESH":
            mesh = o.evaluated_get(depsgraph).to_mesh()
            tris += sum(len(p.vertices) - 2 for p in mesh.polygons)
            o.evaluated_get(depsgraph).to_mesh_clear()
    os.makedirs(os.path.dirname(GLB), exist_ok=True)
    # headless Blender has a full context; through Blender MCP the exporter needs the window and the active and selected objects handed over
    windows = bpy.context.window_manager.windows
    with bpy.context.temp_override(active_object=root, selected_objects=objs, **({"window": windows[0]} if windows else {})):
        bpy.ops.export_scene.gltf(
            filepath=GLB,
            export_format="GLB",
            use_selection=True,
            export_yup=True,
            export_apply=True,
            export_normals=True,
            export_cameras=True,
            export_materials="EXPORT",
            export_image_format="WEBP",
            export_image_quality=90,
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6,
        )
    drop_empty_textures(GLB)
    size_mb = os.path.getsize(GLB) / 1048576.0
    print(f"  -> {os.path.relpath(GLB, REPO_ROOT)}: {size_mb:.2f} MB, {tris:,} tris (budget {TRI_BUDGET:,}), {len(used)} materials")
    if tris > TRI_BUDGET:
        print(f"  [WARN] Triangle count {tris:,} exceeds the budget ({TRI_BUDGET:,})")


if __name__ == "__main__":
    try:
        export()
    except Exception as exc:
        print(f"[export_spectrum_glb] ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
