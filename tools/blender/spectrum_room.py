"""
Room extension for the web view of the Spectrum still life: the -X and -Y walls move outward so they never show when the camera backs away.
Shared by the AO bake (which bakes the extended room) and the exporter (which exports it). Nothing is saved to the .blend.
"""

import numpy as np

ROOM_EXTEND = {"x": (-2.13, -7.13), "y": (-3.11, -8.0)}  # axis: (outer face of the room, new position)
STRETCH = {"Room_Skirting_Back_West": ("x", -7.13)}  # object: (axis, new position of its low end), for pieces that start inside the extended stretch of a wall
KEEP_UV = ("AO",)  # layers baked on the extended room already
WEB_SHIFT = {}  # metres along X per object name, web view only; empty: the web door sits exactly where the .blend has it


def shift_web_objects(sign=1):
    """Move the web-only objects (+1) or put them back (-1); the AO bake and the export both look at the web layout."""
    import bpy
    for name, dx in WEB_SHIFT.items():
        obj = bpy.data.objects.get(name)
        if obj is not None:
            obj.location.x += sign * dx


def is_shell(obj):
    return obj.type == "MESH" and obj.name.startswith("Room_") and "Window" not in obj.name and "Rug" not in obj.name


def world_coords(obj):
    world = np.array(obj.matrix_world)
    return np.array([(world @ np.append(v.co, 1.0))[:3] for v in obj.data.vertices])


def extended_coords(obj, co=None):
    """(original, extended) world coordinates of a room shell object, or None when it does not touch an outer wall.
    A thin object that sits on an edge moves as a whole, a long one stretches its edge vertices."""
    co = world_coords(obj) if co is None else co
    new = co.copy()
    if obj.name in STRETCH:
        axis, target = STRETCH[obj.name]
        i = "xyz".index(axis)
        new[co[:, i] < co[:, i].min() + 0.05, i] = target
        return co, new
    for axis, (edge, target) in ROOM_EXTEND.items():
        i = "xyz".index(axis)
        lo, hi = co[:, i].min(), co[:, i].max()
        if abs(lo - edge) > 0.15:
            continue
        moved = np.ones(len(co), bool) if hi - lo < 0.3 else co[:, i] < lo + 0.15
        new[moved, i] += target - edge
    return None if np.allclose(co, new) else (co, new)


def shift_uvs(obj, co, new):
    """Move the UVs with the vertices (UVs are metres, so the textures keep their scale); the baked layers are left alone."""
    mesh = obj.data
    for layer in mesh.uv_layers:
        if layer.name in KEEP_UV:
            continue
        uv = layer.data
        for poly in mesh.polygons:
            ids, loops = list(poly.vertices), list(poly.loop_indices)
            dp = co[ids[1:]] - co[ids[0]]
            duv = np.array([uv[l].uv for l in loops[1:]]) - np.array(uv[loops[0]].uv)
            jac = np.linalg.lstsq(dp, duv, rcond=None)[0]
            for l, vid in zip(loops, ids):
                uv[l].uv = np.array(uv[l].uv) + (new[vid] - co[vid]) @ jac


def set_world_coords(obj, coords):
    inv = np.linalg.inv(np.array(obj.matrix_world))
    local = (inv @ np.hstack([coords, np.ones((len(coords), 1))]).T).T[:, :3]
    obj.data.vertices.foreach_set("co", local.astype(np.float32).ravel())
    obj.data.update()


def extend_room(objs):
    for obj in objs:
        if not is_shell(obj):
            continue
        pair = extended_coords(obj)
        if pair:
            shift_uvs(obj, *pair)
            set_world_coords(obj, pair[1])
    shift_web_objects(1)
