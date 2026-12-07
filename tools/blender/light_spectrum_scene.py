"""
Preview render for the Spectrum still life, applied to the open scene (nothing is saved, so the exported asset is not affected).
The lights, world and camera come from scene.blend.
Run through Blender MCP after build_spectrum_still_life.py. Writes assets_src/spectrum/preview.png.
"""

import math
import os

import bpy
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets_src", "spectrum", "preview.png")
WINDOW = Vector((0.94, 0.66, 0.55))  # centre of the window in the back wall


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def light(name, kind, loc, target, energy, **props):
    data = bpy.data.lights.new(name, kind)
    data.energy = energy
    data.color = (1, 1, 1)
    for k, v in props.items():
        setattr(data, k, v)
    obj = bpy.data.objects.new(name, data)
    obj.location = loc
    bpy.context.scene.collection.objects.link(obj)
    aim(obj, target)
    return obj


def setup(samples=128, size=(1000, 1250)):
    """Use the base scene's own lights, world, colour management and camera (Camera.001); only the sampling and the preview size change."""
    scene = bpy.context.scene
    scene.camera = bpy.data.objects["Camera.001"]
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.resolution_percentage = 100


def render(path=OUT):
    scene = bpy.context.scene
    scene.render.filepath = os.path.abspath(path)
    scene.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)
    print("rendered", scene.render.filepath, "device", scene.cycles.device)
