"""
STELLALAB.DEV - Pillar 01 (Spectrum): atmosphere pass for the open scene (render only, nothing here is exported).
- exposure back to 0 (a -0.8 left over from an earlier tuning pass made the renders darker than the viewport)
- the window glass shows pure white to the camera and stays transparent to every other ray, so the HDRI still lights the room
- compositor bloom on the bright window, before the colour conversion
- a faint scattering volume over the room (sun shafts) and a cloud of dust motes along the sun beam
Applies in place to the live scene and is safe to run again. Run through Blender MCP (exec the file); save the file yourself.
"""

import math
import random

import bmesh
import bpy
from mathutils import Vector

X0, X1, Y0, Y1, H = -2.03, 2.44, -3.01, 1.44, 2.4  # inner room box
EXPOSURE = 0.0
WINDOW_WHITE = 6.0  # radiance the camera sees through the window (well past white, so the bloom has something to bloom)
BLOOM = {"Threshold": 2.5, "Strength": 0.5, "Size": 0.6, "Smoothness": 0.5}  # threshold above the sunlit walls: only the white window blooms
DENSITY, ANISOTROPY = 0.025, 0.75
DUST_COUNT, DUST_RADIUS_MM, SEED = 700, (2.0, 4.5), 11


def window_white():
    mat = bpy.data.objects["Room_Window_Glass"].data.materials[0]
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    path = nt.nodes.new("ShaderNodeLightPath")
    clear = nt.nodes.new("ShaderNodeBsdfTransparent")
    white = nt.nodes.new("ShaderNodeEmission")
    white.inputs["Strength"].default_value = WINDOW_WHITE
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(path.outputs["Is Camera Ray"], mix.inputs["Fac"])
    nt.links.new(clear.outputs["BSDF"], mix.inputs[1])
    nt.links.new(white.outputs["Emission"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])


def bloom(scene):
    g = scene.compositing_node_group
    render_layers = next(n for n in g.nodes if n.type == "R_LAYERS")
    for old in [n for n in g.nodes if n.name == "Bloom"]:  # re-run: splice the old node out first
        for link in [l for l in g.links if l.from_node == old]:
            g.links.new(render_layers.outputs["Image"], link.to_socket)
        g.nodes.remove(old)
    first = next(l.to_node for l in g.links if l.from_node == render_layers and l.from_socket.name == "Image")
    node = g.nodes.new("CompositorNodeGlare")
    node.name = node.label = "Bloom"
    node.inputs["Type"].default_value = "Bloom"
    node.inputs["Quality"].default_value = "High"
    for key, value in BLOOM.items():
        node.inputs[key].default_value = value
    node.location = (first.location.x - 220, first.location.y)
    g.links.new(render_layers.outputs["Image"], node.inputs["Image"])
    g.links.new(node.outputs["Image"], first.inputs["Image"])


def fx_collection():
    name = "FX (render only)"
    old = bpy.data.collections.get(name)
    if old:
        for o in list(old.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(old)
    coll = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(coll)
    return coll


def volume(coll):
    mat = bpy.data.materials.get("FX_Air") or bpy.data.materials.new("FX_Air")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    skin = nt.nodes.new("ShaderNodeBsdfTransparent")  # the box must be invisible, only its inside matters
    vol.inputs["Color"].default_value = (1, 1, 1, 1)
    vol.inputs["Anisotropy"].default_value = ANISOTROPY
    noise = nt.nodes.new("ShaderNodeTexNoise")  # patchy air so the shafts are not a flat haze
    noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 1.6, 3.0
    ramp = nt.nodes.new("ShaderNodeMapRange")
    ramp.inputs["From Min"].default_value, ramp.inputs["From Max"].default_value = 0.3, 0.8
    ramp.inputs["To Min"].default_value, ramp.inputs["To Max"].default_value = DENSITY * 0.35, DENSITY * 1.6
    coords = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(coords.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Value"])
    nt.links.new(ramp.outputs["Result"], vol.inputs["Density"])
    nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])
    nt.links.new(skin.outputs["BSDF"], out.inputs["Surface"])
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(X1 - X0 - 0.04, Y1 - Y0 - 0.04, H - 0.04), verts=bm.verts)  # inset so it never touches the walls
    mesh = bpy.data.meshes.new("FX_Air")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("FX_Air", mesh)
    obj.location = ((X0 + X1) / 2, (Y0 + Y1) / 2, H / 2)
    obj.data.materials.append(mat)
    obj.display_type = "WIRE"
    obj.visible_shadow = False
    coll.objects.link(obj)


def dust(coll):
    sun = bpy.data.objects["Sun"]
    beam = (sun.matrix_world.to_3x3() @ Vector((0, 0, -1))).normalized()
    rng = random.Random(SEED)
    bm = bmesh.new()
    for _ in range(DUST_COUNT):
        t = rng.uniform(0.2, 4.4)
        start = Vector((X1, rng.uniform(-1.9, 1.0), rng.uniform(0.9, 2.3)))  # a point on the window plane
        centre = start + beam * t + Vector([rng.gauss(0, 0.12) for _ in range(3)])
        if not (X0 < centre.x < X1 and Y0 < centre.y < Y1 and 0.05 < centre.z < H):
            continue
        r = rng.uniform(*DUST_RADIUS_MM) / 1000.0
        sphere = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r)
        bmesh.ops.translate(bm, vec=centre, verts=sphere["verts"])
    mesh = bpy.data.meshes.new("FX_Dust")
    bm.to_mesh(mesh)
    bm.free()
    mat = bpy.data.materials.get("FX_Dust") or bpy.data.materials.new("FX_Dust")
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (1, 0.96, 0.88, 1)
    bsdf.inputs["Emission Color"].default_value = (1, 0.95, 0.85, 1)
    bsdf.inputs["Emission Strength"].default_value = 0.4
    mesh.materials.append(mat)
    obj = bpy.data.objects.new("FX_Dust", mesh)
    obj.visible_shadow = False
    coll.objects.link(obj)
    print("dust motes:", len(mesh.polygons) // 80)


def apply():
    scene = bpy.context.scene
    scene.view_settings.exposure = EXPOSURE
    window_white()
    scene.cycles.volume_bounces = 6
    bloom(scene)
    coll = fx_collection()
    volume(coll)
    dust(coll)
    print("atmosphere applied")


apply()
