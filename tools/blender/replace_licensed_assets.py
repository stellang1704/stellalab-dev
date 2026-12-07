"""
STELLALAB.DEV - Pillar 01 (Spectrum): swap every BlenderKit / Polygoniq derived part of the hand-edited scene for CC0 or own geometry.

Input : assets_src/spectrum/still_life_manual.blend (the scene as edited by hand; never written)
Output: assets_src/spectrum/still_life.blend

Replaced: room shell and window, sideboard, side table, rug, armchairs (Poly Haven modern_arm_chair_01, CC0) and plant (potted_plant_01, CC0).
Surfaces use CC0 Poly Haven scans reduced to luminance (hue comes from the spectral colour factor). The metamer pair keeps the SAME sRGB blue.
Everything that is not a light, the camera or a note ends up under Still_Root, the only exported root.
Run through Blender MCP (exec the file).
"""

import importlib
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import spectrum_shapes as shapes  # noqa: E402
import spectrum_textures as textures  # noqa: E402

importlib.reload(shapes)
importlib.reload(textures)

SRC = os.path.abspath(os.path.join(HERE, "..", "..", "assets_src", "spectrum"))
MANUAL, OUT = os.path.join(SRC, "still_life_manual.blend"), os.path.join(SRC, "still_life.blend")
BLUE = next(p["srgb"] for p in json.load(open(os.path.join(HERE, "spectrum_patches.json"))) if p["name"] == "blue")
X0, X1, Y0, Y1, H, T = -2.03, 2.44, -3.01, 1.44, 2.4, 0.1  # inner room box (metres) and wall thickness, as in the base scene
OPENING = (-1.93, 1.07)  # window opening along the right wall (Y), full height
OLD = ("Plant", "Pot", "Room", "Room.001", "Plane", "Plane.001", "Plane.011", "Window", "CTRL_Hole.001", "Window_Group.001", "Stand", "StandHandle", "Table1", "Modern Carpet.001")
WALL_RGB = (30, 118, 138)  # the teal of the base scene (its wall material was a BlenderKit one)
CHAIR_A, CHAIR_B = ((-0.55, 0.20, 0.35), (0.95, 0.20, -0.45))
TABLE_AT = (0.2, -0.05)
CHART_X, CHART_Z = 0.2, 0.8
HDRI_STRENGTH = 9.0  # the real HDRI is a calibrated overcast sky; this brings the room to the exposure of the base scene
LAMP_SHIFT_X = -0.8  # the CC0 chairs are bigger, so the floor lamp moves out of the seating group
CAMERA_LENS = 42.0  # the CC0 chairs are bigger than the base ones


def srgb_to_linear(c):
    c /= 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def surface(name, rgb, rough=0.5, metal=0.0, role=None, repeat=(1, 1), strength=1.0):
    """Principled material; `role` adds a CC0 scan (grey albedo, normal, roughness) from textures.build_images."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*[srgb_to_linear(c) for c in rgb], 1.0)
    bsdf.inputs["Roughness"].default_value, bsdf.inputs["Metallic"].default_value = rough, metal
    if role:
        textures.attach(mat, IMAGES[role], strength, repeat, IMAGES.get(role + "_r"), IMAGES.get(role + "_a"), MEANS.get(role + "_a", 1.0))
    return mat


def add(name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, uv=("box", 1.0), bevel=0.0):
    if uv:
        shapes.project_uv(bm, *uv)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location, obj.rotation_euler, obj.parent = loc, rot, parent
    obj.data.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = True
    if bevel:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width, mod.segments, mod.limit_method, mod.angle_limit = bevel, 4, "ANGLE", math.radians(30)
    obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL").keep_sharp = True
    bpy.context.scene.collection.objects.link(obj)
    return obj


def slab(name, x0, x1, y0, y1, z0, z1, mat, **kw):
    return add(name, shapes.box((x1 - x0, y1 - y0, z1 - z0)), mat, loc=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), **kw)


def revolve(name, profile, mat, loc, segments=96):
    """Lathe a (radius, height) profile about Z; faces are smooth."""
    bm = bmesh.new()
    ring = [bm.verts.new((r, 0, z)) for r, z in profile]
    for a, b in zip(ring, ring[1:]):
        bm.edges.new((a, b))
    bmesh.ops.spin(bm, geom=bm.verts[:] + bm.edges[:], axis=(0, 0, 1), cent=(0, 0, 0), angle=math.tau, steps=segments)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add(name, bm, mat, loc=loc, uv=("cyl", 1.0))


def import_model(asset):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, "models", asset, f"{asset}.gltf"))
    return [o for o in bpy.data.objects if o not in before]


def back_yaw(obj):
    """Yaw that turns the backrest (the mass above 0.6 m) towards +Y, so the seat faces the camera at yaw 0."""
    pts = [v.co for v in obj.data.vertices]
    cx, cy = sum(p.x for p in pts) / len(pts), sum(p.y for p in pts) / len(pts)
    high = [p for p in pts if p.z > 0.6]
    bx, by = sum(p.x for p in high) / len(high) - cx, sum(p.y for p in high) / len(high) - cy
    return math.pi / 2 - math.atan2(by, bx)


def build_room(walls, floor, trim, frame, glass, ceiling):
    slab("Room_Floor", X0 - T, X1 + T, Y0 - T, Y1 + T, -0.04, 0.0, floor, bevel=0.0)
    slab("Room_Ceiling", X0 - T, X1 + T, Y0 - T, Y1 + T, H, H + 0.04, ceiling)
    slab("Room_Wall_Back", X0 - T, X1 + T, Y1, Y1 + T, 0, H, walls)
    slab("Room_Wall_Front", X0 - T, X1 + T, Y0 - T, Y0, 0, H, walls)
    slab("Room_Wall_Left", X0 - T, X0, Y0, Y1, 0, H, walls)
    slab("Room_Wall_Right_Front", X1, X1 + T, Y0, OPENING[0], 0, H, walls)
    slab("Room_Wall_Right_Back", X1, X1 + T, OPENING[1], Y1, 0, H, walls)
    for name, box in (("Back", (X0, X1, Y1 - 0.012, Y1)), ("Left", (X0, X0 + 0.012, Y0, Y1)), ("Front", (X0, X1, Y0, Y0 + 0.012))):
        slab(f"Room_Skirting_{name}", box[0], box[1], box[2], box[3], 0, 0.09, trim, bevel=0.003)
    # floor-to-ceiling window: outer frame, two mullions, one sill bar and thin glass panes
    fx, fw = X1 + 0.02, 0.05
    y_lo, y_hi = OPENING
    slab("Room_Window_Frame_Top", fx - 0.03, fx + 0.06, y_lo, y_hi, H - fw, H, frame, bevel=0.003)
    slab("Room_Window_Frame_Bottom", fx - 0.03, fx + 0.06, y_lo, y_hi, 0, 0.07, frame, bevel=0.003)
    for i, y in enumerate((y_lo, (y_lo * 2 + y_hi) / 3, (y_lo + y_hi * 2) / 3, y_hi)):
        slab(f"Room_Window_Mullion_{i}", fx - 0.03, fx + 0.06, y - fw / 2, y + fw / 2, 0, H, frame, bevel=0.003)
    slab("Room_Window_Glass", fx + 0.01, fx + 0.015, y_lo, y_hi, 0.07, H - fw, glass, uv=None)


def build_furniture(wood, brass, stone):
    wall_x = (0.0, 1.28)
    slab("Furniture_Sideboard_Body", wall_x[0], wall_x[1], 0.98, 1.43, 0.18, 0.48, wood, bevel=0.004)
    for i, x in enumerate((wall_x[0] + 0.08, wall_x[1] - 0.08)):
        for j, y in enumerate((1.04, 1.37)):
            slab(f"Furniture_Sideboard_Leg_{i}{j}", x - 0.02, x + 0.02, y - 0.02, y + 0.02, 0, 0.18, wood, bevel=0.003)
    mid = (wall_x[0] + wall_x[1]) / 2
    for i, (a, b) in enumerate(((wall_x[0] + 0.015, mid - 0.004), (mid + 0.004, wall_x[1] - 0.015))):
        slab(f"Furniture_Sideboard_Door_{i}", a, b, 0.972, 0.982, 0.195, 0.465, wood, bevel=0.003)
        hx = b - 0.06 if i == 0 else a + 0.06
        slab(f"Furniture_Sideboard_Handle_{i}", hx - 0.008, hx + 0.008, 0.955, 0.972, 0.28, 0.40, brass, bevel=0.003)
    profile = [(0, 0), (0.200, 0), (0.205, 0.012), (0.190, 0.030), (0.110, 0.065), (0.078, 0.140), (0.092, 0.240), (0.165, 0.310), (0.245, 0.337), (0.250, 0.352), (0.244, 0.368), (0, 0.370)]
    revolve("Table_Side", profile, stone, (*TABLE_AT, 0))


def build_rug(mat):
    return add("Room_Rug", shapes.box((2.74, 1.98, 0.025), bevel=0.012), mat, loc=(0.38, -0.32, 0.0125), uv=("box", 1.0))


def place_chairs(cloth_a, cloth_b):
    parts = import_model("modern_arm_chair_01")
    chair = parts[0]
    base = back_yaw(chair)
    slot = next(i for i, s in enumerate(chair.material_slots) if "pillow" in s.material.name)
    twins = []
    for name, (x, y, yaw), cloth in (("Metamer_A", CHAIR_A, cloth_a), ("Metamer_B", CHAIR_B, cloth_b)):
        obj = chair if name == "Metamer_A" else chair.copy()
        if name == "Metamer_B":
            obj.data = chair.data.copy()
            bpy.context.scene.collection.objects.link(obj)
        obj.name, obj.data.name = name, name
        obj.location, obj.rotation_euler = (x, y, 0), (0, 0, base + yaw)
        obj.data.materials[slot] = cloth
        twins.append(obj)
    return twins


def place_plant():
    parts = import_model("potted_plant_01")
    root = bpy.data.objects.new("Plant_Root", None)
    bpy.context.scene.collection.objects.link(root)
    root.location, root.scale = (2.0, 1.1, 0.0), (0.85, 0.85, 0.85)
    for o in parts:
        o.parent = root
        ratio = {"leaves": 0.3, "pebbles": 0.1, "stem": 0.5}.get(o.name.split("_")[-1])
        if ratio:  # the scan is far denser than the web needs
            mod = o.modifiers.new("Decimate", "DECIMATE")
            mod.ratio = ratio
            bpy.context.view_layer.update()
            baked = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            o.modifiers.clear()
            o.data = baked
    return root


def build():
    global IMAGES, MEANS
    bpy.ops.wm.open_mainfile(filepath=MANUAL)
    for name in OLD:
        for o in [bpy.data.objects.get(name)] if name in bpy.data.objects else []:
            bpy.data.objects.remove(o, do_unlink=True)
    for name in ("Metamer_A", "Metamer_B"):
        chair = bpy.data.objects[name]
        for o in (*chair.children_recursive, chair):
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    IMAGES, MEANS = textures.build_images(os.path.join(SRC, "textures"))
    walls = surface("Mat_Wall", WALL_RGB, 0.9, role="wall", repeat=(0.6, 0.6), strength=0.6)
    floor = surface("Mat_Parquet", (176, 136, 96), 0.55, role="parquet", repeat=(0.55, 0.55), strength=0.7)
    ceiling = surface("Mat_Ceiling", (238, 236, 230), 0.9, role="wall", repeat=(0.6, 0.6), strength=0.4)
    trim = surface("Mat_Skirting", (236, 234, 228), 0.5)
    frame = surface("Mat_WindowFrame", (232, 232, 230), 0.4)
    glass = surface("Mat_WindowGlass", (255, 255, 255), 0.0)
    bsdf = next(n for n in glass.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Transmission Weight"].default_value, bsdf.inputs["IOR"].default_value = 1.0, 1.0
    wood = surface("Mat_SideboardWood", (150, 108, 76), 0.5, role="wood", repeat=(3, 3), strength=0.6)
    brass = surface("Mat_Brass", (200, 160, 90), 0.3, metal=1.0)
    stone = surface("Mat_StoneTable", (168, 164, 156), 0.55, role="stone", repeat=(2, 2), strength=0.8)
    rug = surface("Mat_Rug", (226, 220, 205), 0.95, role="rug", repeat=(14, 14), strength=0.5)
    cloth_a = surface("Mat_Cloth_Measured", BLUE, 0.9, role="weave", repeat=(2, 2), strength=0.8)
    cloth_b = surface("Mat_Cloth_Upsampled", BLUE, 0.9, role="weave", repeat=(2, 2), strength=0.8)
    build_room(walls, floor, trim, frame, glass, ceiling)
    build_furniture(wood, brass, stone)
    build_rug(rug)
    place_chairs(cloth_a, cloth_b)
    place_plant()
    root = bpy.data.objects["Still_Root"]
    for o in bpy.data.objects:  # everything visible in the scene is exported through the one root
        if o.parent is None and o.type in {"MESH", "EMPTY"} and o is not root and not o.name.startswith("NOTE_") and not o.name.startswith(("WGT", "DOF", "CTRL")) and o.name != "block":
            matrix = o.matrix_world.copy()
            o.parent = root
            o.matrix_world = matrix
    for name in ("Cylinder", "LampFabric", "LampMetal", "Point"):
        bpy.data.objects[name].location.x += LAMP_SHIFT_X
    shade = bpy.data.objects["LampFabric"]  # the hand-made lamp still wore a BlenderKit shade material
    shade.data.materials.clear()
    shade_mat = surface("Mat_LampShade", (226, 212, 186), 0.9, role="weave", repeat=(4, 4), strength=0.3)
    shade_bsdf = next(n for n in shade_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shade_bsdf.inputs["Emission Color"].default_value, shade_bsdf.inputs["Emission Strength"].default_value = (1.0, 0.78, 0.5, 1), 1.2
    shade.data.materials.append(shade_mat)
    if "LampFabric" in bpy.data.materials:
        bpy.data.materials["LampFabric"].use_fake_user = False
    for img in bpy.data.images:  # textures that only the BlenderKit scene package used
        if "blenderkit" in bpy.path.abspath(img.filepath).lower():
            img.use_fake_user = False
    bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    world = bpy.context.scene.world  # same Poly Haven HDRI, loaded from the repo (the old datablock was a packed 1k copy)
    sky = next(n for n in world.node_tree.nodes if n.type == "TEX_ENVIRONMENT")
    old_sky, sky.image = sky.image, bpy.data.images.load(os.path.join(SRC, "hdri", "farm_road_4k.exr"), check_existing=False)
    bpy.data.images.remove(old_sky)
    next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs["Strength"].default_value = HDRI_STRENGTH
    for coll in (bpy.data.node_groups, bpy.data.images, bpy.data.materials):  # Blender's own essentials stay, made local so the file is portable
        for idb in list(coll):
            if idb.library and "Realistic_Touch" not in idb.library.filepath:
                idb.make_local()
    for lib_name in [lib.name for lib in bpy.data.libraries]:
        lib = bpy.data.libraries.get(lib_name)  # removing one library can take its duplicate with it
        if lib and not any(i.library == lib for coll in (bpy.data.node_groups, bpy.data.images, bpy.data.materials) for i in coll):
            bpy.data.libraries.remove(lib)
    chart = bpy.data.objects["Chart_Root"]
    chart.location.x, chart.location.z = CHART_X, CHART_Z
    bpy.data.objects["Camera.001"].data.lens = CAMERA_LENS
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=OUT)
    print("replaced; saved", OUT)


build()
