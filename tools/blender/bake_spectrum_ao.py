"""
Pillar 01 (Spectrum): bakes ambient occlusion for the web view from Cycles into 'AO' UV layers and grey JPEGs.
Run through Blender MCP on the open still_life.blend: exec this file, call run(), then save the .blend.
Boxes (floor, walls, rug, skirting strips) get a planar 0..1 UV over their bounding box; every other exported mesh is unwrapped with Smart UV Project.
Output: public/models/spectrum/ao/<object>.jpg (one grey map per object, uv1 in the exported glTF) and index.json (the names the web view loads).
File and index names follow three.js node naming (no dots, brackets or spaces), so a map is found from the loaded node name.
"""

import json
import os
import re

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import spectrum_room as room

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
OUT = os.path.join(REPO, "public", "models", "spectrum", "ao")
PLANAR = {"Room_Floor": "xy", "Room_Rug": "xy", "Room_Ceiling": "xy", "Room_Wall_Back": "xz", "Room_Wall_Front": "xz", "Room_Wall_Left": "yz", "Room_Wall_Right_Back": "yz", "Room_Wall_Right_Front": "yz", "Room_Skirting_Back": "xz", "Room_Skirting_Back_West": "xz", "Room_Skirting_Front": "xz", "Room_Skirting_Left": "yz", "Room_Skirting_Right": "yz"}
UNWRAP = ("Metamer_A", "Metamer_B", "Furniture_Sideboard_Top")
SIZE = {"Room_Floor": 1024, "Room_Rug": 1024, "Room_Ceiling": 512, "Room_Wall_Back": 2048, "Room_Wall_Front": 512, "Room_Wall_Left": 512, "Room_Wall_Right_Back": 512, "Room_Wall_Right_Front": 512, "Room_Skirting_Back": 512, "Room_Skirting_Back_West": 256, "Room_Skirting_Front": 512, "Room_Skirting_Left": 512, "Room_Skirting_Right": 512, "Metamer_A": 1024, "Metamer_B": 1024, "Furniture_Sideboard_Top": 512}
# a raw AO pass is faint where a thin object (frame, leaves) meets a wall, so the planar maps get a contrast curve
GAMMA = {"Room_Floor": 1.4, "Furniture_Sideboard_Top": 1.5, "Room_Skirting_Back": 2.0, "Room_Skirting_Back_West": 2.0, "Room_Skirting_Left": 1.6}  # the skirting gets the curve of the wall it sits on
# thin boxes against a wall: the face that looks into the wall (or out of the room) shares its planar UVs with the room-facing one and would overwrite its AO, so its UVs are moved off the 0..1 square
OUTWARD = {"Room_Wall_Back": (0, 1, 0), "Room_Wall_Front": (0, -1, 0), "Room_Wall_Left": (-1, 0, 0), "Room_Ceiling": (0, 0, 1), "Room_Floor": (0, 0, -1), "Room_Skirting_Back": (0, 1, 0), "Room_Skirting_Back_West": (0, 1, 0), "Room_Skirting_Front": (0, -1, 0), "Room_Skirting_Left": (-1, 0, 0), "Room_Skirting_Right": (1, 0, 0), "Room_Wall_Right_Back": (1, 0, 0), "Room_Wall_Right_Front": (1, 0, 0)}
# the 0.37 m wall between the window and the back corner is nearly closed in an AO pass, but the bright window bounces light into it: its map (and the skirting under it) is lifted so it never goes black
LIFT = {"Room_Wall_Right_Back": 0.55, "Room_Skirting_Right": 0.55}
DISTANCE = 0.7  # metres a ray travels before it counts as open sky
WALL_DISTANCE = 1.3  # the walls and the ceiling get a wider reach, so the corners between them read as soft dark creases
WIDE = ("Room_Wall_Back", "Room_Wall_Front", "Room_Wall_Left", "Room_Wall_Right_Back", "Room_Wall_Right_Front", "Room_Ceiling")
SAMPLES = 320
LAYER = "AO"
SKIP = ("Room_Window_Glass", "Chart_Face", "Decor_ceramic_vase_03")  # transparent or emissive surfaces get no AO


def safe(name):
    """The name three.js gives the node (GLTFLoader strips dots, brackets and colons and turns spaces into underscores)."""
    return re.sub(r"[\[\]\.:/]", "", re.sub(r"\s", "_", name))


def extent(obj):
    d = obj.dimensions
    return max(d.x * d.y, d.y * d.z, d.x * d.z) * 2  # about the surface in square metres


def size_of(obj):
    if obj.name in SIZE:
        return SIZE[obj.name]
    area = extent(obj)
    return 1024 if area > 2 else 512 if area > 0.3 else 256 if area > 0.03 else 128


def targets():
    root = bpy.data.objects["Still_Root"]
    return [o for o in root.children_recursive if o.type == "MESH" and not o.name.startswith(SKIP)]


def planar_uv(obj, plane):
    """UVs over the bounding box of the object in the extended room (the web view), assigned to the original vertices."""
    mesh = obj.data
    layer = mesh.uv_layers.get(LAYER) or mesh.uv_layers.new(name=LAYER)
    pair = room.extended_coords(obj) if room.is_shell(obj) else None
    co = pair[1] if pair else room.world_coords(obj)
    a, b = ("xyz".index(c) for c in plane)
    lo, hi = co.min(0), co.max(0)
    for loop in mesh.loops:
        p = co[loop.vertex_index]
        layer.data[loop.index].uv = ((p[a] - lo[a]) / (hi[a] - lo[a]), (p[b] - lo[b]) / (hi[b] - lo[b]))
    return layer


def park_outer_faces(obj):
    """Moves the UVs of the faces that look along OUTWARD out of the baked square (they are hidden against the wall or face the sky)."""
    out = Vector(OUTWARD[obj.name])
    rot = obj.matrix_world.to_3x3()
    layer = obj.data.uv_layers[LAYER]
    for poly in obj.data.polygons:
        if (rot @ poly.normal).dot(out) > 0.5:
            for i in poly.loop_indices:
                layer.data[i].uv = (layer.data[i].uv[0] + 3.0, layer.data[i].uv[1])


def smart_uv(obj):
    layer = obj.data.uv_layers.get(LAYER) or obj.data.uv_layers.new(name=LAYER)
    vl = bpy.context.view_layer
    for o in vl.objects:
        o.select_set(False)
    vl.objects.active = obj
    obj.select_set(True)
    obj.data.uv_layers.active = layer
    bpy.ops.object.mode_set(mode="EDIT")
    bm = bmesh.from_edit_mesh(obj.data)
    for f in bm.faces:
        f.select = True
    bmesh.update_edit_mesh(obj.data)
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.01)
    bpy.ops.object.mode_set(mode="OBJECT")
    return layer


def bake(obj, size):
    img = bpy.data.images.new(f"AO_{obj.name}", size, size, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    temp = []
    for slot in obj.material_slots:
        nt = slot.material.node_tree
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        nt.nodes.active = node
        temp.append((nt, node))
    vl = bpy.context.view_layer
    visibility = (obj.hide_get(), obj.hide_viewport, obj.hide_select)  # the bake needs a selectable object
    obj.hide_set(False)
    obj.hide_viewport = obj.hide_select = False
    for o in vl.objects:
        o.select_set(False)
    vl.objects.active = obj
    obj.select_set(True)
    obj.data.uv_layers.active = obj.data.uv_layers[LAYER]
    bpy.context.scene.world.light_settings.distance = WALL_DISTANCE if obj.name in WIDE else DISTANCE
    bpy.ops.object.bake(type="AO", margin=10, margin_type="EXTEND", use_clear=True)
    for nt, node in temp:
        nt.nodes.remove(node)
    obj.hide_set(visibility[0])
    obj.hide_viewport, obj.hide_select = visibility[1], visibility[2]
    obj.data.uv_layers.active = obj.data.uv_layers[0]
    obj.data.uv_layers[0].active_render = True
    if obj.name in PLANAR:  # smooth the sampling grain of the planar maps (the chair maps have islands, a blur would bleed across them)
        px = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(size, size, 4)
        for axis in (0, 1):
            for _ in range(2):
                px = (np.roll(px, 2, axis) + 2 * np.roll(px, 1, axis) + 3 * px + 2 * np.roll(px, -1, axis) + np.roll(px, -2, axis)) / 9.0
        img.pixels.foreach_set(px.ravel())
    if obj.name in GAMMA:
        px = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(size, size, 4)
        px[..., :3] **= GAMMA[obj.name]
        img.pixels.foreach_set(px.ravel())
    if obj.name in LIFT:
        px = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(size, size, 4)
        px[..., :3] = LIFT[obj.name] + (1.0 - LIFT[obj.name]) * px[..., :3]
        img.pixels.foreach_set(px.ravel())
    img.filepath_raw = os.path.join(OUT, f"{safe(obj.name)}.jpg")
    img.file_format = "JPEG"
    scene = bpy.context.scene
    scene.render.image_settings.quality = 92
    img.save()
    bpy.data.images.remove(img)


def run(only=None):
    """Bake every exported mesh (or only the names given); safe to call in batches, the index lists what is on disk."""
    os.makedirs(OUT, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    saved = (scene.cycles.samples, scene.world.light_settings.distance, scene.cycles.use_denoising)
    scene.cycles.samples, scene.world.light_settings.distance, scene.cycles.use_denoising = SAMPLES, DISTANCE, False
    hidden = [o for o in bpy.data.objects if o.name.startswith(("FX_",)) or o.name.startswith(SKIP)]
    state = [(o, o.hide_render) for o in hidden]
    for o in hidden:
        o.hide_render = True
    shells = [o for o in bpy.data.objects if room.is_shell(o)]
    original = {o.name: room.world_coords(o) for o in shells}
    objs = [o for o in targets() if only is None or o.name in only]
    room.shift_web_objects(1)  # bake the layout the web view has
    try:
        for o in objs:
            if o.name in PLANAR:
                planar_uv(o, PLANAR[o.name])
                if o.name in OUTWARD:
                    park_outer_faces(o)
            else:
                smart_uv(o)
        for o in shells:  # bake with the walls where the web view has them
            pair = room.extended_coords(o, original[o.name])
            if pair:
                room.set_world_coords(o, pair[1])
        for o in objs:
            bake(o, size_of(o))
            print("baked", o.name)
    finally:
        room.shift_web_objects(-1)
        for o in shells:
            room.set_world_coords(o, original[o.name])
        for o, h in state:
            o.hide_render = h
        scene.cycles.samples, scene.world.light_settings.distance, scene.cycles.use_denoising = saved
    names = sorted(f[:-4] for f in os.listdir(OUT) if f.endswith(".jpg"))
    with open(os.path.join(OUT, "index.json"), "w") as fh:
        json.dump(names, fh)
