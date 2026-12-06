"""
STELLALAB.DEV - Pillar 01 (Spectrum) still life builder.

Builds the still-life scene through Blender MCP (or headless) and saves assets_src/spectrum/still_life.blend:
  glazed vase, brass cup, two linen cloths (the metamer pair), citrus and a 24-patch ColorChecker chart.
Colours of the chart and of the cloths come from tools/blender/spectrum_patches.json (D65 sRGB of the measured
ColorChecker spectra). The two cloths carry the SAME sRGB colour on purpose: RGB cannot tell them apart, the
route assigns the measured spectrum to cloth A and the upsampled one to cloth B.

Units are metres, the table top is Z = 0, the scene origin is the table centre, the camera looks along +Y.
Run: exec the file in Blender MCP, then run export_spectrum_glb.py.
"""

import json
import math
import os

import bmesh
import bpy
from mathutils import Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "assets_src", "spectrum")
PATCHES = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "spectrum_patches.json")))
BLUE = next(p["srgb"] for p in PATCHES if p["name"] == "blue")
NOTES = [
    "NOTE_01 // Budget: under 150k triangles, at most 12 materials, textures are sRGB PNG inside the sRGB gamut.",
    "NOTE_02 // Naming: Still_Root is the only exported root; Cloth_Metamer_A (measured) and Cloth_Metamer_B (upsampled) carry the same sRGB blue.",
    "NOTE_03 // Units: metres, table top at Z=0, origin at the table centre, Blender Z-up (exported as glTF Y-up).",
    "NOTE_04 // No baked lighting: the route computes colour from the light source, so materials stay plain albedo.",
    "NOTE_05 // Export: blender --background assets_src/spectrum/still_life.blend --python tools/blender/export_spectrum_glb.py",
]


def srgb_to_linear(c):
    c /= 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def clear_scene():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in list(block):
            block.remove(item)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def material(name, rgb, rough=0.5, metal=0.0, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*[srgb_to_linear(c) for c in rgb], 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if coat:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.05
    return mat


def make(name, bm, mat, parent, loc=(0, 0, 0), rot=(0, 0, 0), smooth=True):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location, obj.rotation_euler = loc, rot
    obj.parent = parent
    obj.data.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = smooth
    bpy.context.scene.collection.children["01_STILL_LIFE"].objects.link(obj)
    return obj


def smooth_profile(points, per_segment=6):
    """Catmull-Rom resample of a (radius, height) profile so lathed shapes read as smooth curves."""
    pts = [points[0], *points, points[-1]]
    out = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = pts[i - 1], pts[i], pts[i + 1], pts[i + 2]
        for k in range(per_segment):
            t = k / per_segment
            out.append(tuple(0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t ** 3) for j in (0, 1)))
    out.append(points[-1])
    return [(max(r, 0.001), max(z, 0.0)) for r, z in out]


def lathe(profile, segments=48):
    """Surface of revolution around Z from (radius, height) points."""
    profile = smooth_profile(profile)
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0, z)) for r, z in profile]
    edges = [bm.edges.new((a, b)) for a, b in zip(verts, verts[1:])]
    bmesh.ops.spin(bm, geom=verts + edges, axis=(0, 0, 1), cent=(0, 0, 0), angle=math.tau, steps=segments)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def sphere(radius, scale=(1, 1, 1), cut_below=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=radius)
    for v in bm.verts:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
    if cut_below is not None:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, cut_below), plane_no=(0, 0, 1), clear_inner=True)
    return bm


def box(size, subdiv=0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if subdiv:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=subdiv, use_grid_fill=True)
    return bm


def cloth(size, seed):
    """Folded linen: a subdivided slab with a soft double fold and fine ripples."""
    bm = box(size, subdiv=14)
    for v in bm.verts:
        x, y = v.co.x / size[0], v.co.y / size[1]
        v.co.z += (0.5 + v.co.z / size[2]) * (0.004 * math.sin(6.0 * x + seed) + 0.003 * math.cos(9.0 * y + 2 * seed))
    return bm


def chart_atlas():
    """6 x 4 patch atlas, one pixel block per patch, saved as an sRGB PNG next to the .blend."""
    w, h, cell = 6, 4, 32
    pixels = []
    for row in range(h * cell):
        for col in range(w * cell):
            p = PATCHES[(h - 1 - row // cell) * w + col // cell]["srgb"]
            gap = (row % cell < 2) or (col % cell < 2)
            rgb = (0.02, 0.02, 0.02) if gap else tuple(srgb_to_linear(c) for c in p)
            pixels.extend((*rgb, 1.0))
    img = bpy.data.images.new("ColorChecker_Atlas", w * cell, h * cell, alpha=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels = pixels
    img.filepath_raw = os.path.join(OUT_DIR, "colorchecker_atlas.png")
    img.file_format = "PNG"
    img.save()
    return img


def chart(parent):
    atlas = chart_atlas()
    mat = bpy.data.materials.new("Mat_ColorChecker")
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image, tex.interpolation = atlas, "Closest"
    mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.8
    body = material("Mat_ChartBody", (28, 28, 30), rough=0.6)
    tilt = math.radians(68)
    # face with atlas UVs, then a thin black back/frame behind it
    bm = bmesh.new()
    w_, h_ = 0.27, 0.18
    vs = [bm.verts.new(p) for p in ((-w_ / 2, 0, 0), (w_ / 2, 0, 0), (w_ / 2, 0, h_), (-w_ / 2, 0, h_))]
    face = bm.faces.new(vs)
    uv = bm.loops.layers.uv.new("UVMap")
    for loop, uvc in zip(face.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uv].uv = uvc
    root = bpy.data.objects.new("Chart_Root", None)
    root.parent = parent
    root.location = (0.23, 0.02, 0.0)
    root.rotation_euler = (0, 0, math.radians(-24))
    bpy.context.scene.collection.children["01_STILL_LIFE"].objects.link(root)
    make("Chart_Face", bm, mat, root, loc=(0, 0.004, 0.012), rot=(math.pi / 2 - tilt, 0, 0), smooth=False)
    make("Chart_Frame", box((0.29, 0.012, 0.2)), body, root, loc=(0, 0.0, 0.1), rot=(math.pi / 2 - tilt, 0, 0), smooth=False)
    make("Chart_Foot", box((0.29, 0.07, 0.01)), body, root, loc=(0, 0.045, 0.005), smooth=False)
    return root


def rest_on_table(pivot):
    """Lift a tilted object so its lowest vertex touches the table top (Z = 0)."""
    bpy.context.view_layer.update()
    low = min((c.matrix_world @ v.co).z for c in pivot.children for v in c.data.vertices)
    pivot.location.z -= low


def room(parent):
    """Backdrop for realism: floor, back wall with a window opening, frame and a bright sky plane. Hidden by the route on demand."""
    wall = bpy.data.materials.new("Mat_Wall")
    wall.use_nodes = True
    next(n for n in wall.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (0.55, 0.53, 0.5, 1)
    sky = bpy.data.materials.new("Mat_WindowSky")
    sky.use_nodes = True
    next(n for n in sky.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (0.9, 0.93, 0.97, 1)
    table = bpy.data.materials["Mat_Table"]
    grp = bpy.data.objects.new("Room_Root", None)
    grp.parent = parent
    bpy.context.scene.collection.children["01_STILL_LIFE"].objects.link(grp)
    y, t = 0.9, 0.1
    pieces = {  # name: (size, centre) around a 0.9 x 0.7 m window whose sill is 0.25 m above the table
        "Room_Wall_Left": ((1.55, t, 3.0), (-1.225, y, 0.75)),
        "Room_Wall_Right": ((1.55, t, 3.0), (1.225, y, 0.75)),
        "Room_Wall_Below": ((0.9, t, 1.0), (0.0, y, -0.25)),
        "Room_Wall_Above": ((0.9, t, 1.55), (0.0, y, 1.725)),
        "Room_Floor": ((4.0, 3.0, 0.05), (0.0, 0.2, -0.775)),
        "Room_Frame_Sill": ((1.0, 0.16, 0.04), (0.0, y - 0.03, 0.27)),
        "Room_WindowSky": ((3.0, 0.02, 2.2), (0.0, y + 0.9, 0.6)),
    }
    for name, (size, centre) in pieces.items():
        make(name, box(size), sky if name == "Room_WindowSky" else wall, grp, loc=centre, smooth=False)
    for i, (x, yy) in enumerate(((-0.55, -0.35), (0.55, -0.35), (-0.55, 0.35), (0.55, 0.35))):
        make(f"Room_TableLeg_{i}", box((0.06, 0.06, 0.75)), table, grp, loc=(x, yy, -0.415), smooth=False)


def add_notes():
    notes = bpy.data.collections.new("00_NOTES (Not Exported)")
    bpy.context.scene.collection.children.link(notes)
    for text in NOTES:
        e = bpy.data.objects.new(text, None)
        e.empty_display_type = "PLAIN_AXES"
        e.hide_viewport = e.hide_render = True
        notes.objects.link(e)


def build():
    clear_scene()
    still = bpy.data.collections.new("01_STILL_LIFE")
    bpy.context.scene.collection.children.link(still)
    root = bpy.data.objects.new("Still_Root", None)
    still.objects.link(root)

    mats = {
        "table": material("Mat_Table", (150, 143, 134), rough=0.55),
        "glaze": material("Mat_Glaze", (14, 92, 102), rough=0.12, coat=1.0),
        "brass": material("Mat_Brass", (205, 160, 70), rough=0.28, metal=1.0),
        "cloth_a": material("Mat_Cloth_Measured", BLUE, rough=0.95),
        "cloth_b": material("Mat_Cloth_Upsampled", BLUE, rough=0.95),
        "orange": material("Mat_OrangePeel", next(p["srgb"] for p in PATCHES if p["name"] == "orange"), rough=0.5),
        "flesh": material("Mat_CitrusFlesh", next(p["srgb"] for p in PATCHES if p["name"] == "orange yellow"), rough=0.3),
        "lemon": material("Mat_LemonPeel", next(p["srgb"] for p in PATCHES if p["name"] == "yellow"), rough=0.5),
    }
    make("Table_Top", box((1.2, 0.8, 0.04)), mats["table"], root, loc=(0, 0, -0.02), smooth=False)
    make("Vase_Glazed", lathe([(0.001, 0), (0.05, 0.002), (0.085, 0.05), (0.095, 0.11), (0.07, 0.19), (0.035, 0.235), (0.045, 0.26), (0.04, 0.262)], 48), mats["glaze"], root, loc=(-0.2, 0.12, 0))
    make("Cup_Brass", lathe([(0.001, 0), (0.03, 0.002), (0.034, 0.01), (0.05, 0.075), (0.052, 0.078), (0.048, 0.078), (0.031, 0.012)], 40), mats["brass"], root, loc=(-0.01, 0.1, 0.0))
    make("Cloth_Metamer_A", cloth((0.24, 0.17, 0.014), 0.3), mats["cloth_a"], root, loc=(-0.14, -0.2, 0.007), rot=(0, 0, math.radians(4)))
    make("Cloth_Metamer_B", cloth((0.24, 0.17, 0.014), 1.7), mats["cloth_b"], root, loc=(0.14, -0.2, 0.007), rot=(0, 0, math.radians(-3)))
    make("Orange_Whole", sphere(0.035, (1, 1, 0.95)), mats["orange"], root, loc=(-0.38, 0.0, 0.034))
    pivot = bpy.data.objects.new("Orange_Half", None)
    pivot.parent, pivot.location, pivot.rotation_euler = root, (-0.30, -0.05, 0.034), (math.pi - 0.45, 0, 0.3)
    still.objects.link(pivot)
    make("Orange_Half_Rind", sphere(0.0345, cut_below=0.0), mats["orange"], pivot)
    disc = bmesh.new()
    bmesh.ops.create_circle(disc, cap_ends=True, segments=32, radius=0.034)
    make("Orange_Half_Flesh", disc, mats["flesh"], pivot, loc=(0, 0, 0.0004), smooth=False)
    rest_on_table(pivot)
    make("Lemon_Whole", sphere(0.03, (1.25, 0.9, 0.9)), mats["lemon"], root, loc=(-0.08, -0.07, 0.027), rot=(0, 0, math.radians(25)))
    chart(root)
    room(root)
    add_notes()
    still.hide_render = False

    tris = sum(len(o.data.polygons) for o in still.objects if o.type == "MESH")
    print(f"built: {len(still.objects)} objects, {len(bpy.data.materials)} materials, ~{tris} polygons")
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_DIR, "still_life.blend"))


os.makedirs(OUT_DIR, exist_ok=True)
build()
