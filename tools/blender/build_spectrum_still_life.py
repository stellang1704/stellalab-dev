"""
STELLALAB.DEV - Pillar 01 (Spectrum) living-room scene builder.

Opens assets_src/spectrum/scene.blend (the base living room: walls, armchair, lamp, sideboard, paintings, carpet, lights, camera and world; never saved over),
deletes the small loose objects (the sideboard books and vase, the glass, the dish, the low-table book and the smallest painting) and puts the Spectrum props in
their place, then saves assets_src/spectrum/still_life.blend. Only the Still_Root hierarchy is exported, so the room and the furniture never reach the .glb.

Props: two cloth notebooks (the metamer pair: the SAME sRGB blue on purpose, since RGB cannot tell them apart; the route assigns the measured spectrum to
Metamer_A and the upsampled one to Metamer_B), a ColorChecker print on the wall, an amethyst cluster, a stoneware vase, a laser-etched crystal ball and a
scrambled Rubik's cube. Colours of the chart and of the notebooks come from tools/blender/spectrum_patches.json (D65 sRGB of the measured ColorChecker spectra).

Units are metres, the floor is Z = 0 and the scene origin is the corner of the base room. Run: exec the file in Blender MCP, then run export_spectrum_glb.py.
"""

import importlib
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import spectrum_shapes as shapes  # noqa: E402
import spectrum_textures as textures  # noqa: E402

importlib.reload(shapes)
importlib.reload(textures)  # the Blender MCP session keeps modules between runs

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "assets_src", "spectrum")
PATCHES = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "spectrum_patches.json")))
BLUE = next(p["srgb"] for p in PATCHES if p["name"] == "blue")
EDGE = 0.0015  # default bevel width in metres on hard-surface parts
NOTES = [
    "NOTE_01 // Budget: about 150k triangles for the props (optimise later), materials are not capped, textures are sRGB PNG inside the sRGB gamut.",
    "NOTE_02 // Naming: Still_Root is the only exported root; Metamer_A (measured) and Metamer_B (upsampled) are two notebooks and carry the same sRGB blue; Chart_Face is the ColorChecker print.",
    "NOTE_03 // Units: metres, floor at Z=0, origin at the corner of the base room, Blender Z-up (exported as glTF Y-up). The room and furniture of scene.blend are NOT exported.",
    "NOTE_04 // No baked lighting: the route computes colour from the light source, so materials stay plain albedo. Emission-only parts: the crystal-ball lamp and galaxy.",
    "NOTE_05 // Export: blender --background assets_src/spectrum/still_life.blend --python tools/blender/export_spectrum_glb.py",
]


def srgb_to_linear(c):
    c /= 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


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


def make(name, bm, mat, parent, loc=(0, 0, 0), rot=(0, 0, 0), smooth=True, uv=None):
    if uv and uv[0] != "keep":
        shapes.project_uv(bm, *uv)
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
    for v in bm.verts:  # close the pinhole at the poles (profile radii are clamped to 1 mm)
        if math.hypot(v.co.x, v.co.y) < 0.00101:
            v.co.x = v.co.y = 0.0
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def shell(outer, thickness, base, segments=64):
    """A hollow vessel of revolution: the outer (radius, height) profile from the axis up to the rim, an inner wall offset inwards."""
    inner = [(max(r - thickness, 0.001), max(z, base)) for r, z in reversed(outer[1:])]
    inner = [p for i, p in enumerate(inner) if i == 0 or abs(p[0] - inner[i - 1][0]) + abs(p[1] - inner[i - 1][1]) > 1e-6]
    inner.append((0.001, base))
    rim_r = (outer[-1][0] + inner[0][0]) / 2  # a rounded lip rather than a flat cut
    return lathe(outer + [(rim_r, outer[-1][1] + thickness * 0.3)] + inner, segments)


def wobble(bm, amount, seed, frequency=5.0):
    """Hand-made irregularity: scale every ring radially by a smooth noise of angle and height (amount is the relative size, 0.01 = 1 %)."""
    for v in bm.verts:
        a = math.atan2(v.co.y, v.co.x)
        k = 1.0 + amount * noise.noise(Vector((math.cos(a) * frequency, math.sin(a) * frequency, v.co.z * 30.0 + seed)))
        v.co.x *= k
        v.co.y *= k
    return bm


def ridges(bm, amplitude, pitch, seed=0.0):
    """Throwing rings of a wheel-thrown pot: the radius oscillates along the height (amplitude in metres, pitch = ring spacing)."""
    for v in bm.verts:
        r = math.hypot(v.co.x, v.co.y)
        if r < 0.0015:
            continue
        k = 1.0 + amplitude * (math.sin(math.tau * v.co.z / pitch + 1.5 * noise.noise(Vector((v.co.z * 20, seed, 0)))) / r)
        v.co.x *= k
        v.co.y *= k
    return bm


def chart_atlas():
    """6 x 4 patch atlas, one pixel block per patch, saved as an sRGB PNG next to the .blend."""
    w, h, cell, margin = 6, 4, 32, 12  # a black border of 12 px all round, 2 px gaps between patches (the web view draws the same layout)
    pixels = []
    for row in range(h * cell + 2 * margin):
        for col in range(w * cell + 2 * margin):
            r, c = row - margin, col - margin
            inside = 0 <= r < h * cell and 0 <= c < w * cell
            gap = not inside or (r % cell < 2) or (c % cell < 2) or (r % cell >= cell - 2) or (c % cell >= cell - 2)
            rgb = (0.02, 0.02, 0.02) if gap else tuple(srgb_to_linear(v) for v in PATCHES[(h - 1 - r // cell) * w + c // cell]["srgb"])
            pixels.extend((*rgb, 1.0))
    img = bpy.data.images.new("ColorChecker_Atlas", w * cell + 2 * margin, h * cell + 2 * margin, alpha=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels = pixels
    img.filepath_raw = os.path.join(OUT_DIR, "colorchecker_atlas.png")
    img.file_format = "PNG"
    img.save()
    return img


def chart(parent, paper, walnut, loc):
    """The ColorChecker as a printed swatch poster pinned flat to the back wall: 24 raised paper chips on a cream card page over a thin wood backing.
    `loc` is the foot of the page (x, y, z) with y just in front of the wall. Every chip samples the middle of its own atlas cell (the web view
    repaints the atlas per light source)."""
    atlas = chart_atlas()
    mat = bpy.data.materials.new("Mat_ColorChecker")
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image, tex.interpolation = atlas, "Closest"
    mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.6
    page_w, page_h, pitch, chip_w, chip_h, lift = 0.21, 0.158, 0.0295, 0.026, 0.0245, 0.0004
    cols, rows, cell, margin = 6, 4, 32, 12
    atlas_w, atlas_h = cols * cell + 2 * margin, rows * cell + 2 * margin
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    for r in range(rows):
        for c in range(cols):
            cu, cv = (margin + c * cell + cell / 2) / atlas_w, (margin + r * cell + cell / 2) / atlas_h
            x, z = (c - (cols - 1) / 2) * pitch, page_h / 2 + (r - (rows - 1) / 2) * pitch
            ring = [bm.verts.new((x + dx * chip_w / 2, -0.0015, z + dz * chip_h / 2)) for dx, dz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            top = [bm.verts.new((v.co.x, -0.0015 - lift, v.co.z)) for v in ring]
            faces = [bm.faces.new(top[::-1])] + [bm.faces.new((ring[i], ring[(i + 1) % 4], top[(i + 1) % 4], top[i])) for i in range(4)]
            for f in faces:
                for loop in f.loops:
                    loop[uv].uv = (cu, cv)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    root = bpy.data.objects.new("Chart_Root", None)
    root.parent, root.location = parent, loc
    bpy.context.scene.collection.children["01_STILL_LIFE"].objects.link(root)
    make("Chart_Frame", box((page_w, 0.003, page_h)), paper, root, loc=(0, 0, page_h / 2), smooth=False, uv=BOX_UV)
    make("Chart_Face", bm, mat, root, loc=(0, 0, 0), smooth=False)
    make("Chart_Back", box((0.19, 0.010, 0.15)), walnut, root, loc=(0, 0.0065, 0.075), smooth=False, uv=BOX_UV)
    return root


# Bevel width in metres by object-name prefix (first match wins); hard-surface parts default to EDGE, every bevel has 4 segments and follows edges sharper than 30 degrees.
BEVEL_WIDTH = (("Chart_Face", 0.0),)
# parts whose names do not share their first two tokens still belong to one prop
GROUPS = (("Chart_", "Chart"),)


def finish_shading(obj):
    """Smooth shading on every polygon, a 4-segment angle bevel on hard-surface parts, then a weighted normal modifier.
    Organic and lathed parts (own_shading) keep their own normals."""
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if obj.get("own_shading"):
        return
    width = next((w for prefix, w in BEVEL_WIDTH if obj.name.startswith(prefix)), EDGE)
    if width:
        bevel = obj.modifiers.new("Bevel", "BEVEL")
        bevel.width, bevel.segments, bevel.limit_method, bevel.angle_limit = width, 4, "ANGLE", math.radians(30)
    normals = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    normals.mode, normals.weight, normals.keep_sharp = "FACE_AREA", 50, True


def check_collisions(still):
    """Props must not intersect each other. Parts of one prop share a group (the first two name tokens; the chart is one group); the desk, the shelves and the
    room are not checked because everything rests on them. Returns a list of problems and prints them."""
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    groups = {}
    for o in still.objects:
        if o.type != "MESH" or o.name.startswith(("Room_", "Table_")):
            continue
        key = next((group for prefix, group in GROUPS if o.name.startswith(prefix)), "_".join(o.name.split("_")[:2]))
        mesh = o.evaluated_get(dg).to_mesh()
        verts = [o.matrix_world @ v.co for v in mesh.vertices]
        groups.setdefault(key, []).append((verts, [tuple(p.vertices) for p in mesh.polygons]))
    trees = {}
    for key, parts in groups.items():
        verts, polys, offset = [], [], 0
        for v, p in parts:
            verts += v
            polys += [tuple(i + offset for i in poly) for poly in p]
            offset += len(v)
        trees[key] = BVHTree.FromPolygons(verts, polys)
    keys = sorted(groups)
    problems = [f"{a} intersects {b}" for i, a in enumerate(keys) for b in keys[i + 1:] if trees[a].overlap(trees[b])]
    print("collision check:", "clean" if not problems else problems)
    return problems


def add_notes():
    notes = bpy.data.collections.new("00_NOTES (Not Exported)")
    bpy.context.scene.collection.children.link(notes)
    for text in NOTES:
        e = bpy.data.objects.new(text, None)
        e.empty_display_type = "PLAIN_AXES"
        e.hide_viewport = e.hide_render = True
        notes.objects.link(e)


box = shapes.box
BOX_UV = ("box", 1.0)
BASE_SCENE = os.path.join(OUT_DIR, "scene.blend")
# Small loose objects of the base living room that the Spectrum props replace (the sideboard books and vase, the glass and its dish on the side table,
# the book on the low table and the smallest painting).
REMOVE = ("Book1", "Book2", "Book3", "Book4", "Book5", "Book6", "Book7", "Vase", "Circle.003", "Circle.004", "Plane.010", "Painting 5")  # loose decor and the smallest painting, which the chart replaces
CHAIR_B_OFFSET = (0.85, 0.0, 0.0)
CAMERA_LENS = 50.0  # wider than the base 59.5 so both chairs fit the frame
CHART_AT = (1.38, 1.428, 1.271)


def build_materials():
    """The metamer pair carries the SAME sRGB blue on purpose; the route gives each its own spectrum."""
    return {
        "cloth_a": material("Mat_Cloth_Measured", BLUE, 0.95),
        "cloth_b": material("Mat_Cloth_Upsampled", BLUE, 0.95),
        "card": material("Mat_Card", (222, 218, 208), 0.7),
        "walnut": material("Mat_Walnut", (74, 53, 37), 0.6, coat=0.3),
    }


def load_base_scene():
    """Open scene.blend (never saved over) and delete the small loose objects that the Spectrum props replace. The room, furniture, lights, camera and
    world stay as they are; only the Still_Root hierarchy is exported."""
    bpy.ops.wm.open_mainfile(filepath=BASE_SCENE)
    for name in REMOVE:
        obj = bpy.data.objects.get(name)
        if obj is not None:
            bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)


def clone_chair(chair, name, offset):
    """A second armchair that shares every mesh, so the pair differs only by fabric material."""
    twin = chair.copy()
    twin.name = name
    twin.parent = None
    twin.location = chair.location + Vector(offset)
    for child in chair.children_recursive:
        c = child.copy()
        c.parent = twin
        c.matrix_parent_inverse = child.matrix_parent_inverse.copy()
        for coll in chair.users_collection:
            coll.objects.link(c)
    for coll in chair.users_collection:
        coll.objects.link(twin)
    return twin


def build():
    load_base_scene()
    still = bpy.data.collections.new("01_STILL_LIFE")
    bpy.context.scene.collection.children.link(still)
    root = bpy.data.objects.new("Still_Root", None)
    still.objects.link(root)
    mats = build_materials()
    chair_a = bpy.data.objects["Boucle Armchair"]
    chair_b = clone_chair(chair_a, "Metamer_B", CHAIR_B_OFFSET)
    chair_a.name = "Metamer_A"
    for chair, mat in ((chair_a, mats["cloth_a"]), (chair_b, mats["cloth_b"])):
        chair.parent = root
        for part in (p for p in (chair, *chair.children_recursive) if not p.name.startswith("Leg")):  # per-object materials: the twin shares its meshes with the original
            for slot in part.material_slots:
                slot.link = "OBJECT"
                slot.material = mat
    bpy.data.objects["Camera.001"].data.lens = CAMERA_LENS
    chart(root, mats["card"], mats["walnut"], CHART_AT)
    add_notes()
    textures.apply(os.path.join(OUT_DIR, "textures"))
    bpy.context.view_layer.update()
    tris = sum(len(o.data.polygons) for o in still.objects if o.type == "MESH")
    print(f"built: {len(still.objects)} objects, {len(bpy.data.materials)} materials, ~{tris} polygons")
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_DIR, "still_life.blend"))


os.makedirs(OUT_DIR, exist_ok=True)
build()
