"""
Pillar 01 (Spectrum): second finishing pass applied in place to the open still_life.blend (re-runnable, then save the file).
 - Planter: a matte sage bowl on four light wooden legs (replaces the glossy urn), the pebbles are trimmed to fit.
 - Sideboard: four CC0 decor pieces (Poly Haven) on top, darker, more grainy walnut veneer.
 - Window: a Japanese shoji grid of thin wooden bars over the glass, in real wood.
 - Door: a panelled door on the back wall, left of the lamp.
 - Glass vase: the tall tapered vase as clear glass.
 - Lamp shade: a yellow CC0 paper scan on a seamless cylindrical UV.
Run through Blender MCP: exec this file, call run(), then save the .blend.
"""

import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import spectrum_shapes as shapes
import spectrum_textures as textures
from finish_spectrum_scene import principled

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
DECOR_DIR = os.path.join(REPO, "assets_src", "spectrum", "assets", "decor")
TOP_Z = 0.48  # top of the sideboard
DECOR_TRIS = 6000  # triangle target per decor piece after decimation
POT_CENTRE = (2.0, 1.1)
SAGE = (0.205, 0.26, 0.165)  # linear, about sRGB (122, 138, 110)
OAK = (0.36, 0.19, 0.08)  # light wooden legs and window bars
# (asset, size axis, size in metres, x, y, rotation in degrees, books to keep or None)
DECOR = (
    ("ceramic_vase_03", "h", 0.34, 0.15, 1.24, 0, None),
    ("book_encyclopedia_set_01", "w", 0.2, 0.6, 1.2, -6, 8),
    ("ceramic_vase_04", "h", 0.22, 0.97, 1.22, 25, None),
    ("brass_vase_03", "h", 0.16, 1.16, 1.12, 0, None),
)


def clear(prefix):
    doomed = {o.name for o in bpy.data.objects if o.name.startswith(prefix)}
    for obj in [o for o in bpy.data.objects if o.name in doomed]:
        doomed.update(c.name for c in obj.children_recursive)
    for name in doomed:
        if name in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[name])


def box(bm, x0, x1, y0, y1, z0, z1):
    v = [bm.verts.new(p) for p in ((x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1))]
    for quad in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        bm.faces.new([v[i] for i in quad])


def new_object(name, bm, material, parent, smooth=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = smooth
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    obj.parent = parent
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mean_of(img):
    px = np.empty(len(img.pixels), np.float32)
    img.pixels.foreach_get(px)
    return float(px.reshape(-1, 4)[:, 0].mean())


def wood_material(name, colour, rough, repeat=(14, 14), strength=0.9):
    mat = principled(name, colour, rough)
    a = bpy.data.images["T_WoodScan_A"]
    textures.attach(mat, bpy.data.images["T_WoodScan_N"], strength, repeat, bpy.data.images["T_WoodScan_R"], a, mean_of(a))
    return mat


def stretch_contrast(img, k):
    """Widen the grey albedo around its mean (once per image: the factor is remembered on the image)."""
    if img.get("contrast_k") == k:
        return
    px = np.empty(len(img.pixels), np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    m = px[:, 0].mean()
    px[:, :3] = np.clip(m + (px[:, :3] - m) * k, 0.02, 1.0)
    img.pixels.foreach_set(px.ravel())
    img.update()
    img.pack()
    img["contrast_k"] = k


def add_pot(root):
    pot = bpy.data.objects["potted_plant_01_pot"]
    outer = [(0.0, 0.14), (0.095, 0.14), (0.125, 0.145), (0.15, 0.16), (0.17, 0.19), (0.19, 0.24), (0.21, 0.30), (0.225, 0.37), (0.235, 0.44), (0.243, 0.50), (0.246, 0.54)]
    inner = [(0.232, 0.54), (0.23, 0.50), (0.22, 0.44), (0.208, 0.37), (0.192, 0.30), (0.172, 0.24), (0.15, 0.19), (0.12, 0.16), (0.0, 0.155)]
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0.0, z)) for r, z in outer + inner]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1), angle=math.tau, steps=64, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    shapes.sharpen(bm, 50.0)
    shapes.project_uv(bm, "box", 1.0)
    bmesh.ops.translate(bm, vec=(*POT_CENTRE, 0.0), verts=bm.verts)
    inv = pot.matrix_world.inverted()  # the object keeps its transform, the vertices are written in its local space
    bmesh.ops.transform(bm, matrix=inv, verts=bm.verts)
    mesh = pot.data
    old_materials = [m for m in mesh.materials]
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = True
    mesh.update()
    if not old_materials:
        mesh.materials.append(bpy.data.materials["Mat_Glaze"])
    glaze = bpy.data.materials["Mat_Glaze"]
    bsdf = next(n for n in glaze.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*SAGE, 1.0)
    bsdf.inputs["Coat Weight"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.6
    mix = next(n for n in glaze.node_tree.nodes if n.type == "MIX")
    mix.inputs["B"].default_value = (*(min(c / mean_of(bpy.data.images["T_WallScan_A.001"]), 1.0) for c in SAGE), 1.0)
    # pebbles: only the top is seen; keep them inside the narrower bowl
    pebbles = bpy.data.objects["potted_plant_01_pebbles"]
    bm = bmesh.new()
    bm.from_mesh(pebbles.data)
    w = pebbles.matrix_world
    low = [v for v in bm.verts if (w @ v.co).z < 0.36]
    bmesh.ops.delete(bm, geom=low, context="VERTS")
    cx, cy = POT_CENTRE
    for v in bm.verts:
        p = w @ v.co
        v.co = pebbles.matrix_world.inverted() @ Vector((cx + (p.x - cx) * 0.9, cy + (p.y - cy) * 0.9, p.z))
    bm.to_mesh(pebbles.data)
    bm.free()
    # four tapered legs, splayed outwards
    clear("Plant_Pot_Legs")
    bm = bmesh.new()
    for k in range(4):
        a = math.radians(45 + 90 * k)
        d, t = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
        top_c, bot_c = d * 0.115 + Vector((0, 0, 0.16)), d * 0.17
        pts = []
        for c, half in ((bot_c, 0.02), (top_c, 0.026)):
            for sd, st in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                pts.append(bm.verts.new(Vector(POT_CENTRE + (0.0,)) + c + d * sd * half * 0.9 + t * st * half))
        for quad in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            bm.faces.new([pts[i] for i in quad])
    bmesh.ops.bevel(bm, geom=bm.verts[:] + bm.edges[:], offset=0.003, segments=2, affect="EDGES")
    shapes.project_uv(bm, "box", 1.0)
    new_object("Plant_Pot_Legs", bm, wood_material("Mat_PotWood", OAK, 0.55), bpy.data.objects["Plant_Root"])
    legs = bpy.data.objects["Plant_Pot_Legs"]
    legs.matrix_parent_inverse = legs.parent.matrix_world.inverted()


def import_decor(root):
    clear("Decor_")
    sideboard = bpy.data.objects["Furniture_Sideboard_Top"]
    for asset, axis, size, x, y, rot, keep in DECOR:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(DECOR_DIR, asset, f"{asset}_1k.gltf"))
        new = [o for o in bpy.data.objects if o not in before]
        meshes = [o for o in new if o.type == "MESH"]
        new_names = [o.name for o in new]
        if keep:  # a few whole books: decimating the 20-book set hollows out the page blocks
            meshes.sort(key=lambda o: o.matrix_world.translation.x)
            for o in meshes[keep:]:
                bpy.data.objects.remove(o)
            meshes = meshes[:keep]
            new = [bpy.data.objects[n] for n in new_names if n in bpy.data.objects]  # the removed books are gone from the list too
        holder = bpy.data.objects.new(f"Decor_{asset}", None)
        bpy.context.scene.collection.objects.link(holder)
        for o in new:
            if o.parent is None:
                o.parent = holder
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        s = size / ((hi.z - lo.z) if axis == "h" else (hi.x - lo.x))
        centre = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
        holder.matrix_world = Matrix.Translation((x, y, TOP_Z)) @ Matrix.Rotation(math.radians(rot), 4, "Z") @ Matrix.Scale(s, 4) @ Matrix.Translation(-centre)
        holder.parent = root
        holder.matrix_parent_inverse = root.matrix_world.inverted()
        tris = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)
        ratio = 1.0 if keep else min(1.0, DECOR_TRIS / tris)
        for o in meshes:
            o.name = f"Decor_{asset}_{o.name}"[:60]
            o.select_set(False)
            if ratio < 1.0:
                o.modifiers.new("Decimate", "DECIMATE").ratio = ratio
        print("decor", asset, "scale", round(s, 3), "tris", tris, "->", int(tris * ratio))


def tune_wood():
    for name in ("Mat_Veneer", "Mat_VeneerVertical"):
        mat = bpy.data.materials[name]
        bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Base Color"].default_value = (0.105, 0.045, 0.02, 1.0)
        next(n for n in mat.node_tree.nodes if n.type == "MIX").inputs["B"].default_value = (min(0.105 / mean_of(bpy.data.images["T_VeneerScan_A"]), 1.0), min(0.045 / mean_of(bpy.data.images["T_VeneerScan_A"]), 1.0), min(0.02 / mean_of(bpy.data.images["T_VeneerScan_A"]), 1.0), 1.0)
        next(n for n in mat.node_tree.nodes if n.type == "NORMAL_MAP").inputs["Strength"].default_value = 1.4
    stretch_contrast(bpy.data.images["T_VeneerScan_A"], 1.7)


def add_window(root):
    for obj in [o for o in bpy.data.objects if o.name.startswith("Room_Window_") and o.name != "Room_Window_Glass"]:
        bpy.data.objects.remove(obj)
    y0, y1, z0, z1 = -1.93, 1.07, 0.07, 2.35  # the opening
    frame = bmesh.new()
    box(frame, 2.43, 2.52, y0 - 0.02, y1 + 0.03, 0.0, z0)  # sill
    box(frame, 2.43, 2.52, y0 - 0.02, y1 + 0.03, z1, 2.4)  # head
    for y in (-1.95, -0.95, 0.05, 1.05):  # stiles between the three sliding panels
        box(frame, 2.43, 2.52, y, y + 0.05, 0.0, 2.4)
    shapes.project_uv(frame, "box", 1.0)
    new_object("Room_Window_Frame", frame, wood_material("Mat_WindowFrame.new", OAK, 0.5, (10, 10)), root)
    grid = bmesh.new()
    rows = 6
    for k in range(1, rows):  # horizontal kumiko rails across the three panels
        z = z0 + (z1 - z0) * k / rows
        box(grid, 2.455, 2.495, y0, y1, z - 0.008, z + 0.008)
    for panel in range(3):  # four columns per panel: three thin bars between the stiles
        left = -1.9 + panel
        for c in (0.25, 0.5, 0.75):
            y = left + 0.95 * c
            box(grid, 2.455, 2.495, y - 0.007, y + 0.007, z0, z1)
    shapes.project_uv(grid, "box", 1.0)
    new_object("Room_Window_Kumiko", grid, bpy.data.materials["Mat_WindowFrame.new"], root)
    old = bpy.data.materials.get("Mat_WindowFrame")
    if old:
        bpy.data.materials.remove(old)
    bpy.data.materials["Mat_WindowFrame.new"].name = "Mat_WindowFrame"


def add_door(root):
    """A white panelled door in an architrave on the back wall, left of the lamp, brass knob. Not named Room_*: the web view only extends the -X and -Y walls."""
    clear("Door")
    wall = 1.44  # inner face of the back wall; the door stands out towards -Y
    x0, x1, z1 = -1.89, -1.17, 2.05  # leaf opening
    paint = bpy.data.materials["Mat_Skirting"]
    parts = bmesh.new()
    for x in (x0 - 0.07, x1):  # architrave
        box(parts, x, x + 0.07, wall - 0.025, wall, 0.0, z1 + 0.07)
    box(parts, x0 - 0.07, x1 + 0.07, wall - 0.025, wall, z1, z1 + 0.07)
    box(parts, x0, x1, wall - 0.012, wall, 0.0, z1)  # leaf, set slightly into the opening
    cols = 2
    pw = (x1 - x0 - 0.1 * (cols + 1)) / cols
    for zl, zh in ((0.1, 0.9), (1.0, 1.55), (1.65, 1.95)):  # raised panels: two over three
        for c in range(cols):
            xa = x0 + 0.1 + c * (pw + 0.1)
            box(parts, xa, xa + pw, wall - 0.02, wall - 0.012, zl, zh)
    shapes.project_uv(parts, "box", 1.0)
    new_object("Door", parts, paint, root)
    knob = bmesh.new()
    bmesh.ops.create_uvsphere(knob, u_segments=20, v_segments=12, radius=0.025, matrix=Matrix.Translation((x1 - 0.08, wall - 0.04, 1.0)))
    new_object("Door_Knob", knob, bpy.data.materials["Metal"], root, smooth=True)


def clear_glass_vase():
    """The original tall tapered vase, as plain clear glass (transmission in Blender; the web view renders it as faint alpha with reflections)."""
    glass = bpy.data.materials.get("Mat_ClearGlass") or bpy.data.materials.new("Mat_ClearGlass")
    glass.use_nodes = True
    bsdf = next(n for n in glass.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (0.98, 0.99, 1.0, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.02
    bsdf.inputs["IOR"].default_value = 1.45
    bsdf.inputs["Transmission Weight"].default_value = 1.0
    for obj in bpy.data.objects:
        if obj.type == "MESH" and obj.name.startswith("Decor_ceramic_vase_03"):
            obj.data.materials.clear()
            obj.data.materials.append(glass)


PAPER_DIR = os.path.join(REPO, "assets_src", "spectrum", "assets", "paper006")
PAPER_TINT = (1.0, 0.80, 0.48)  # warm yellow paper
PAPER_REPEAT = 3  # whole tiles around the shade, so the wrap-around seam matches


def paper_shade():
    """Yellow paper shade: a CC0 paper scan (ambientCG Paper006) on a cylindrical UV with a whole number of tiles around, so no seam shows."""
    shade = bpy.data.objects["LampFabric"]
    bm = bmesh.new()
    bm.from_mesh(shade.data)
    for layer in list(bm.loops.layers.uv):
        bm.loops.layers.uv.remove(layer)
    shapes.project_uv(bm, "cyl", 1.0)  # u 0..1 around the axis, v in metres
    bm.to_mesh(shade.data)
    bm.free()
    mat = principled("Mat_PaperShade", (0.8, 0.8, 0.8), 0.8)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    uv = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (PAPER_REPEAT, 3.0, 1)
    nt.links.new(uv.outputs["UV"], mapping.inputs["Vector"])

    def image(name, colour):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(os.path.join(PAPER_DIR, f"Paper006_2K-JPG_{name}.jpg"), check_existing=True)
        tex.image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
        nt.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
        return tex

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    mix.inputs["B"].default_value = (*PAPER_TINT, 1.0)
    nt.links.new(image("Color", True).outputs["Color"], mix.inputs["A"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.6
    nt.links.new(image("NormalGL", False).outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(image("Roughness", False).outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    # light passes through thin paper: subsurface plus a faint warm glow from the bulb inside
    bsdf.inputs["Subsurface Weight"].default_value = 0.7
    bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.6, 0.3)
    bsdf.inputs["Subsurface Scale"].default_value = 0.03
    bsdf.inputs["Emission Color"].default_value = (*PAPER_TINT, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 0.35
    shade.data.materials.clear()
    shade.data.materials.append(mat)


def remove_stale_ao_nodes():
    for mat in bpy.data.materials:
        if mat.node_tree:
            for node in [n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image and n.image.name.startswith("AO_")]:
                mat.node_tree.nodes.remove(node)
    for img in [i for i in bpy.data.images if i.name.startswith("AO_") and i.users == 0]:
        bpy.data.images.remove(img)


def run():
    root = bpy.data.objects["Still_Root"]
    remove_stale_ao_nodes()
    add_pot(root)
    import_decor(root)
    tune_wood()
    add_window(root)
    add_door(root)
    clear_glass_vase()
    paper_shade()
