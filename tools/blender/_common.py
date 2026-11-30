"""Helpers shared by the Blender build and export scripts."""

import os

import bpy


def reset_scene():
    """Opens the user's startup.blend (keeping window layouts) and clears its default data."""
    # read_homefile() falls back to the factory UI in --background mode, so open the file explicitly.
    startup = os.path.join(bpy.utils.user_resource("CONFIG"), "startup.blend")
    if os.path.exists(startup):
        bpy.ops.wm.open_mainfile(filepath=startup, load_ui=True)
    elif os.environ.get("ALLOW_FACTORY_STARTUP") == "1":
        bpy.ops.wm.read_homefile()
    else:
        raise FileNotFoundError(
            f"Cannot read user startup.blend at '{startup}'. Run with BypassSandbox=true (or set ALLOW_FACTORY_STARTUP=1)."
        )
    scene = bpy.context.scene
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def ensure_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(col)
    return col


def validate_scale_unit(obj):
    sx, sy, sz = obj.scale
    if max(abs(sx - 1.0), abs(sy - 1.0), abs(sz - 1.0)) > 1e-4:
        raise ValueError(
            f"Object '{obj.name}' has non-unit scale ({sx:.3f}, {sy:.3f}, {sz:.3f}). Apply Scale (Ctrl+A) first."
        )
