"""
Pillar 01 (Spectrum): licence and quality fixes applied in place to the open still_life.blend (re-runnable, then save the file).
 - Metal (lamp and base): the BlenderKit dirt group is gone, so the material is rebuilt as a plain Principled brass.
 - Room_Rug: the BlenderKit polyester rug becomes a CC0 wool boucle scan (Poly Haven) with a cream colour.
 - Planter: the BlenderKit Porcelain textures become a plain white glaze.
 - Chart: a dark walnut frame around the white mount; lamp shade and planter get finer texture detail.
Run through Blender MCP: exec this file, call run(), then save the .blend.
"""

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import spectrum_shapes as shapes
import spectrum_textures as textures

RUG_RGB = (0.62, 0.58, 0.50)  # linear, a warm cream
GLAZE_RGB = (0.78, 0.76, 0.71)
BRASS = (0.55, 0.31, 0.075)
RUG_REPEAT = 12  # tiles per metre of the boucle scan


def principled(name, colour, rough, metal=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*colour, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def swap(old_name, new_mat):
    old = bpy.data.materials[old_name]
    for obj in bpy.data.objects:
        for slot in obj.material_slots:
            if slot.material == old:
                slot.material = new_mat
    bpy.data.materials.remove(old)
    new_mat.name = old_name if old_name == "Metal" else new_mat.name


def images(out_dir):
    names = ("T_RugScan_N", "T_RugScan_R", "T_RugScan_A")
    if not all(n in bpy.data.images for n in names):
        built, means = textures.scan_images(out_dir)
        return built["rug"], built["rug_r"], built["rug_a"], means["rug_a"]
    a = bpy.data.images["T_RugScan_A"]
    px = np.empty(len(a.pixels), np.float32)
    a.pixels.foreach_get(px)
    return bpy.data.images["T_RugScan_N"], bpy.data.images["T_RugScan_R"], a, float(px.reshape(-1, 4)[:, 0].mean())


FRAME_BAR = 0.035  # frame width in metres
FRAME_DEPTH = 0.04


def add_chart_frame():
    """One walnut frame around the white mount of the ColorChecker poster (a single ring, so the corners have no seams), parented to Chart_Root."""
    for old in [o for o in bpy.data.objects if o.name.startswith("Chart_FrameWood")]:
        bpy.data.objects.remove(old)
    mount, root = bpy.data.objects["Chart_Frame"], bpy.data.objects["Chart_Root"]
    pts = [mount.matrix_world @ Vector(c) for c in mount.bound_box]
    x0, x1 = min(p.x for p in pts) - FRAME_BAR, max(p.x for p in pts) + FRAME_BAR
    z0, z1 = min(p.z for p in pts) - FRAME_BAR, max(p.z for p in pts) + FRAME_BAR
    y_front = max(p.y for p in pts) - FRAME_DEPTH + 0.002
    bm = bmesh.new()
    outer = [bm.verts.new((x, y_front, z)) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))]
    inner = [bm.verts.new((x, y_front, z)) for x, z in ((x0 + FRAME_BAR, z0 + FRAME_BAR), (x1 - FRAME_BAR, z0 + FRAME_BAR), (x1 - FRAME_BAR, z1 - FRAME_BAR), (x0 + FRAME_BAR, z1 - FRAME_BAR))]
    faces = [bm.faces.new((outer[i], outer[(i + 1) % 4], inner[(i + 1) % 4], inner[i])) for i in range(4)]
    extruded = bmesh.ops.extrude_face_region(bm, geom=faces)
    bmesh.ops.translate(bm, vec=(0, FRAME_DEPTH, 0), verts=[v for v in extruded["geom"] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=bm.verts[:] + bm.edges[:], offset=0.004, segments=3, affect="EDGES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    shapes.sharpen(bm, 25.0)  # the large faces stay flat, only the rounding is smooth
    shapes.project_uv(bm, "box", 1.0)
    mesh = bpy.data.meshes.new("Chart_FrameWood")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Chart_FrameWood", mesh)
    obj.parent = root
    obj.matrix_parent_inverse = root.matrix_world.inverted()
    mesh.materials.append(bpy.data.materials["Mat_Walnut"])
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL").keep_sharp = True
    bpy.context.scene.collection.objects.link(obj)


def add_detail():
    """Finer weave on the lamp shade; a speckled, slightly undulating glaze on the planter (scan detail, hue stays in the colour factor)."""
    shade = bpy.data.materials["Mat_LampShade"].node_tree
    next(n for n in shade.nodes if n.type == "MAPPING").inputs["Scale"].default_value = (24, 24, 1)  # the shade UVs run about 0.9 per metre: ~4 cm per weave tile
    next(n for n in shade.nodes if n.type == "NORMAL_MAP").inputs["Strength"].default_value = 2.2
    glaze = bpy.data.materials.get("Mat_Glaze")
    if glaze:
        for n in [n for n in glaze.node_tree.nodes if n.type not in ("OUTPUT_MATERIAL", "BSDF_PRINCIPLED")]:
            glaze.node_tree.nodes.remove(n)
        a = bpy.data.images["T_WallScan_A.001"]
        px = np.empty(len(a.pixels), np.float32)
        a.pixels.foreach_get(px)
        textures.attach(glaze, bpy.data.images["T_WallScan_N.001"], 0.9, (14, 14), bpy.data.images["T_WallScan_R.001"], a, float(px.reshape(-1, 4)[:, 0].mean()))


def run(out_dir=None):
    out_dir = out_dir or bpy.path.abspath("//textures_scans")
    if "Metal" in bpy.data.materials:  # brass with a faint roughness variation, no node group
        brass = principled("Metal.new", BRASS, 0.24, 1.0)
        swap("Metal", brass)
    if "Polyester rug fabric texure" in bpy.data.materials:
        normal, rough, albedo, mean = images(out_dir)
        rug = principled("Mat_Rug", RUG_RGB, 0.95)
        textures.attach(rug, normal, 0.8, (RUG_REPEAT, RUG_REPEAT), rough, albedo, mean)
        swap("Polyester rug fabric texure", rug)
    if "Porcelain" in bpy.data.materials:
        glaze = principled("Mat_Glaze", GLAZE_RGB, 0.16)
        bsdf = next(n for n in glaze.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Coat Weight"].default_value = 0.4
        swap("Porcelain", glaze)
    add_chart_frame()
    add_detail()
    print("materials:", sorted(m.name for m in bpy.data.materials))
