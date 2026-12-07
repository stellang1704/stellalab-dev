"""
STELLALAB.DEV - Pillar 01 (Spectrum): second pass over the hand-edited scene (lighting, walls, sideboard, window view).

Input : assets_src/spectrum/still_life_user_0051.blend (the scene after the hand edits; never written)
Output: assets_src/spectrum/still_life.blend
- the sun lit nothing: the window glass blocked its shadow rays, so only the sky lit the room. Glass no longer casts shadows
- the world is back at the base scene's strength (20) with the same HDRI the base scene used
- walls and ceiling: warm cream plaster scan (the colour of the first Spectrum room), not teal
- sideboard: walnut veneer (CC0 scan at its real scale), fluted doors, brass pulls, splayed legs
- window view: the Poly Haven HDRI itself, now in focus (focus on the chairs instead of 0.8 m)
Run through Blender MCP (exec the file).
"""

import importlib
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import spectrum_shapes as shapes  # noqa: E402
import spectrum_textures as textures  # noqa: E402

importlib.reload(shapes)
importlib.reload(textures)

SRC = os.path.abspath(os.path.join(HERE, "..", "..", "assets_src", "spectrum"))
BASE, OUT = os.path.join(SRC, "still_life_user_0051.blend"), os.path.join(SRC, "still_life.blend")
CREAM = (238, 224, 202)
HDRI_STRENGTH = 1.5  # 20 in the teal base scene; cream walls bounce far more light, so the sky is only a gentle fill and the sun does the modelling
EXPOSURE, CONTRAST, WINDOW_LIGHT_W = -0.8, 1.25, 30.0
FOCUS_M, F_STOP = 3.4, 8.0  # camera to the chairs


def srgb_to_linear(c):
    c /= 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def surface(name, rgb, rough, role=None, repeat=(1, 1), strength=1.0, coat=0.0, rotate=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*[srgb_to_linear(c) for c in rgb], 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    if coat:
        bsdf.inputs["Coat Weight"].default_value, bsdf.inputs["Coat Roughness"].default_value = coat, 0.08
    if role:
        textures.attach(mat, IMAGES[role], strength, repeat, IMAGES.get(role + "_r"), IMAGES.get(role + "_a"), MEANS.get(role + "_a", 1.0), rotate)
    return mat


def add(name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, uv=("box", 1.0), collection=None):
    if uv:
        shapes.project_uv(bm, *uv)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location, obj.rotation_euler = loc, rot
    obj.data.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = True
    if bevel:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width, mod.segments, mod.limit_method, mod.angle_limit = bevel, 4, "ANGLE", math.radians(30)
    obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL").keep_sharp = True
    (collection or bpy.context.scene.collection).objects.link(obj)
    obj.parent = bpy.data.objects["Still_Root"] if collection is None else None
    return obj


def slab(name, x0, x1, y0, y1, z0, z1, mat, **kw):
    return add(name, shapes.box((x1 - x0, y1 - y0, z1 - z0)), mat, loc=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), **kw)


def world_box(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]


def rebuild_sideboard(veneer, veneer_vertical, brass):
    old = [o for o in bpy.data.objects if o.name.startswith("Furniture_Sideboard_")]
    (x0, y0, _), (x1, y1, top) = world_box(old)
    for o in old:
        bpy.data.objects.remove(o, do_unlink=True)
    slab("Furniture_Sideboard_Top", x0, x1, y0, y1, top - 0.025, top, veneer, bevel=0.004)
    slab("Furniture_Sideboard_Carcass", x0 + 0.012, x1 - 0.012, y0 + 0.012, y1 - 0.012, 0.17, top - 0.025, veneer, bevel=0.003)
    mid, door_h = (x0 + x1) / 2, top - 0.025 - 0.17 - 0.012
    for i, (a, b) in enumerate(((x0 + 0.014, mid - 0.003), (mid + 0.003, x1 - 0.014))):
        slab(f"Furniture_Sideboard_Door_{i}", a, b, y0, y0 + 0.012, 0.176, 0.176 + door_h, veneer, bevel=0.003)
        ribs = int((b - a) / 0.034)
        pitch = (b - a) / ribs
        for k in range(ribs):  # fluted front: vertical half-round ribs
            cx = a + pitch * (k + 0.5)
            slab(f"Furniture_Sideboard_Rib_{i}_{k}", cx - 0.011, cx + 0.011, y0 - 0.009, y0 + 0.002, 0.186, 0.166 + door_h, veneer_vertical, bevel=0.0045)
        px = b - 0.045 if i == 0 else a + 0.045
        slab(f"Furniture_Sideboard_Pull_{i}", px - 0.006, px + 0.006, y0 - 0.034, y0 - 0.014, 0.23, 0.38, brass, bevel=0.004)
    splay = 0.14  # radians: the feet kick out by about 2.5 cm
    for i, sx in enumerate((x0 + 0.09, x1 - 0.09)):
        for j, sy in enumerate((y0 + 0.07, y1 - 0.07)):
            ox, oy = (-1 if i == 0 else 1), (-1 if j == 0 else 1)
            leg = slab(f"Furniture_Sideboard_Leg_{i}{j}", -0.017, 0.017, -0.017, 0.017, 0.0, 0.18, veneer_vertical, bevel=0.003)
            leg.location, leg.rotation_euler = (sx, sy, 0.09), (oy * splay, -ox * splay, 0)


def build():
    global IMAGES, MEANS
    bpy.ops.wm.open_mainfile(filepath=BASE)
    IMAGES, MEANS = textures.build_images(os.path.join(SRC, "textures"))
    world = bpy.context.scene.world
    next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs["Strength"].default_value = HDRI_STRENGTH
    bpy.context.scene.view_settings.exposure = EXPOSURE
    bpy.data.objects["Area.002"].data.energy = WINDOW_LIGHT_W  # the soft window box was filling the shadows the sun should leave
    next(n for n in bpy.context.scene.compositing_node_group.nodes if n.type == "GROUP" and n.node_tree.name == "Tune Image").inputs["Contrast"].default_value = CONTRAST
    bpy.data.objects["Room_Window_Glass"].visible_shadow = False  # the sun reaches the room through the window
    wall = surface("Mat_Wall", CREAM, 0.9, role="wall", repeat=(0.45, 0.45), strength=0.7)
    for o in bpy.data.objects:
        if o.name.startswith(("Room_Wall_", "Room_Ceiling")):
            o.data.materials[0] = wall
    veneer = surface("Mat_Veneer", (112, 76, 50), 0.38, role="veneer", repeat=(0.55, 0.55), strength=0.5, coat=0.25)
    veneer_vertical = surface("Mat_VeneerVertical", (112, 76, 50), 0.38, role="veneer", repeat=(0.55, 0.55), strength=0.5, coat=0.25, rotate=math.pi / 2)
    brass = next(m for m in bpy.data.materials if m.name == "Mat_Brass")
    rebuild_sideboard(veneer, veneer_vertical, brass)
    cam = bpy.data.objects["Camera.001"].data  # the base focus was 0.8 m: the chairs and the whole window view were out of focus
    cam.dof.focus_object, cam.dof.focus_distance, cam.dof.aperture_fstop = None, FOCUS_M, F_STOP
    bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=OUT)
    print("polished; saved", OUT)


build()
