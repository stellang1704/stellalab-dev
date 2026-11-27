"""
STELLALAB.DEV — Pillar 02 (Spatial Imaging) Blender 5.x Asset Generator
Builds high-detail architectural & topographic blockout sources with exact Outliner
hierarchy, naming prefixes, and physical animation pivots:
  - assets_src/spatial/spatial_dioramas.blend  (Sector_FR, Sector_FI, Sector_JP, Sector_BE)
  - assets_src/spatial/drone.blend             (Drone_Root + Rotor_* + Gimbal_Yaw/Pitch)

Run headless via:
  "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" --background --python tools/blender/build_spatial_assets.py
"""

import math
import os
import random
import bpy
import bmesh
from mathutils import Matrix, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "assets_src", "spatial")


# ---------------------------------------------------------------------------
# Scene & Mesh Utilities
# ---------------------------------------------------------------------------

def reset_scene():
    """Load the user's personal startup.blend (preserving custom window layouts/workspaces)
    and clear only default scene objects/collections."""
    bpy.ops.wm.read_homefile()
    scene = bpy.context.scene
    # Remove default objects (Cube, Camera, Light, etc.) while preserving UI workspaces
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in list(scene.collection.children):
        scene.collection.children.unlink(col)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)
    for mesh in list(bpy.data.meshes):
        bpy.data.meshes.remove(mesh)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def ensure_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(col)
    return col


def get_or_create_mat(name, rgba, metallic=0.1, roughness=0.55):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = rgba
            bsdf.inputs["Metallic"].default_value = metallic
            bsdf.inputs["Roughness"].default_value = roughness
        mat.diffuse_color = rgba
    return mat


def add_outliner_notes(lines):
    """Create a top-level non-exported Outliner collection holding quick-reference Empty notes."""
    col = ensure_collection("00_NOTES (Not Exported)")
    for line in lines:
        note = bpy.data.objects.new(line, None)
        note.empty_display_size = 0.01
        note.hide_viewport = True
        note.hide_render = True
        col.objects.link(note)


def create_empty(name, col, location=(0.0, 0.0, 0.0), parent=None):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 1.2
    obj.location = location
    col.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def bm_to_object(name, bm, col, parent=None, material=None, location=(0.0, 0.0, 0.0)):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    col.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    if material is not None:
        obj.data.materials.append(material)
    return obj


def animate_linear_loop(obj, start_loc, end_loc, frame_start=1, frame_end=240):
    """Animate object location linearly from start_loc to end_loc for seamless box-clipped looping."""
    obj.location = start_loc
    obj.keyframe_insert(data_path="location", frame=frame_start)
    obj.location = end_loc
    obj.keyframe_insert(data_path="location", frame=frame_end)
    action = obj.animation_data.action if obj.animation_data else None
    if not action:
        return
    fcurves = getattr(action, "fcurves", None)
    if fcurves is None and hasattr(action, "layers"):
        fcurves = [
            fc
            for layer in action.layers
            for strip in layer.strips
            for bag in strip.channelbags
            for fc in bag.fcurves
        ]
    for fc in (fcurves or []):
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"


def add_box(bm, center, size, rot_z=0.0, bevel=0.0):
    """Append an axis-aligned or Z-rotated box into bmesh."""
    sx, sy, sz = size
    mat = (
        Matrix.Translation(Vector(center))
        @ Matrix.Rotation(rot_z, 4, "Z")
        @ Matrix.Diagonal((sx, sy, sz, 1.0))
    )
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    if bevel > 0.0:
        verts = ret["verts"]
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=bevel,
            segments=1,
            affect="EDGES",
            clamp_overlap=True,
        )
    return ret["verts"]


def add_cylinder(bm, center, radius, height, segments=16, rot=(0.0, 0.0, 0.0)):
    mat = (
        Matrix.Translation(Vector(center))
        @ Matrix.Rotation(rot[2], 4, "Z")
        @ Matrix.Rotation(rot[1], 4, "Y")
        @ Matrix.Rotation(rot[0], 4, "X")
    )
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=radius,
        depth=height,
        matrix=mat,
    )


def add_cone(bm, center, r1, r2, height, segments=16, rot=(0.0, 0.0, 0.0)):
    mat = (
        Matrix.Translation(Vector(center))
        @ Matrix.Rotation(rot[2], 4, "Z")
        @ Matrix.Rotation(rot[1], 4, "Y")
        @ Matrix.Rotation(rot[0], 4, "X")
    )
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=r1,
        radius2=r2,
        depth=height,
        matrix=mat,
    )


def add_strut(bm, p1, p2, thickness=0.14):
    """Add a square-section structural strut connecting two 3D points."""
    v1 = Vector(p1)
    v2 = Vector(p2)
    diff = v2 - v1
    length = diff.length
    if length < 1e-5:
        return
    mid = (v1 + v2) * 0.5
    quat = Vector((0.0, 0.0, 1.0)).rotation_difference(diff.normalized())
    mat = Matrix.Translation(mid) @ quat.to_matrix().to_4x4() @ Matrix.Diagonal((thickness, thickness, length, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)


def add_pitched_prism(bm, cx, cy, z_base, width_x, depth_y, ridge_h, rot_z=0.0):
    """Add a triangular pitched roof prism (ridge along Y before rot_z)."""
    hw = width_x * 0.5
    hd = depth_y * 0.5
    local_pts = [
        Vector((-hw, -hd, 0.0)),
        Vector((hw, -hd, 0.0)),
        Vector((hw, hd, 0.0)),
        Vector((-hw, hd, 0.0)),
        Vector((0.0, -hd, ridge_h)),
        Vector((0.0, hd, ridge_h)),
    ]
    mat = Matrix.Translation(Vector((cx, cy, z_base))) @ Matrix.Rotation(rot_z, 4, "Z")
    vs = [bm.verts.new(mat @ p) for p in local_pts]
    faces = [
        (0, 3, 2, 1),  # bottom
        (0, 1, 4),     # front gable
        (2, 3, 5),     # back gable
        (1, 2, 5, 4),  # right slope
        (3, 0, 4, 5),  # left slope
    ]
    for f in faces:
        bm.faces.new([vs[i] for i in f])


def add_plinth(col, parent, suffix, mat_plinth):
    """36m x 36m isometric chamfered plinth below Z = 0 with coordinate rim ticks."""
    bm = bmesh.new()
    # Main geological base skirt (-2.0m to -0.18m)
    add_box(bm, (0.0, 0.0, -1.09), (36.0, 36.0, 1.82), bevel=0.18)
    # Upper recessed collar rim (-0.18m to 0.0m)
    add_box(bm, (0.0, 0.0, -0.09), (36.4, 36.4, 0.18), bevel=0.05)
    # 4 corner technical brackets
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_box(bm, (sx * 17.85, sy * 17.85, -1.0), (0.8, 0.8, 2.02))
    # Coordinate tick ribs every 6m along outer perimeter
    for t in (-12.0, -6.0, 0.0, 6.0, 12.0):
        add_box(bm, (t, 18.22, -0.55), (0.22, 0.16, 0.9))
        add_box(bm, (t, -18.22, -0.55), (0.22, 0.16, 0.9))
        add_box(bm, (18.22, t, -0.55), (0.16, 0.22, 0.9))
        add_box(bm, (-18.22, t, -0.55), (0.16, 0.22, 0.9))
    return bm_to_object(f"Plinth_{suffix}", bm, col, parent=parent, material=mat_plinth)


def add_detailed_building(bm, rng, cx, cy, z0, w, d, h, style="fr", setback=False):
    """Build an architectural block with seeded facade ribs, cornice bands, and rooftop equipment."""
    jw = w * rng.uniform(0.92, 1.08)
    jd = d * rng.uniform(0.92, 1.08)
    jh = h * rng.uniform(0.88, 1.15)
    ox = cx + rng.uniform(-0.18, 0.18)
    oy = cy + rng.uniform(-0.18, 0.18)
    add_box(bm, (ox, oy, z0 + jh * 0.5), (jw, jd, jh), bevel=0.05)

    # Horizontal floor-slab cornice bands every ~1.8m
    floors = max(1, int(jh / 1.85))
    for fl in range(1, floors):
        fz = z0 + fl * (jh / floors)
        add_box(bm, (ox, oy, fz), (jw + 0.10, jd + 0.10, 0.10))

    # Vertical facade pilasters / window mullions on X & Y faces
    if style in ("fr", "jp"):
        for fx in (-jw * 0.28, jw * 0.28):
            add_box(bm, (ox + fx, oy, z0 + jh * 0.5), (0.12, jd + 0.12, jh * 0.94))
        for fy in (-jd * 0.28, jd * 0.28):
            add_box(bm, (ox, oy + fy, z0 + jh * 0.5), (jw + 0.12, 0.12, jh * 0.94))

    # Roof parapet + setback mechanical penthouse / spire / chimney
    add_box(bm, (ox, oy, z0 + jh + 0.10), (jw + 0.16, jd + 0.16, 0.20))
    if setback or rng.random() < 0.55:
        sh = rng.uniform(0.75, 1.85 if style == "jp" else 1.15)
        sw = jw * rng.uniform(0.48, 0.68)
        sd = jd * rng.uniform(0.48, 0.68)
        add_box(bm, (ox, oy, z0 + jh + 0.20 + sh * 0.5), (sw, sd, sh), bevel=0.04)
        top_z = z0 + jh + 0.20 + sh
        if style == "jp" and rng.random() < 0.45:
            add_cylinder(bm, (ox + sw * 0.18, oy - sd * 0.15, top_z + 0.10), 0.72, 0.18, segments=12)
            add_cone(bm, (ox - sw * 0.2, oy + sd * 0.2, top_z + 0.85), 0.07, 0.02, 1.7, segments=8)
        else:
            add_box(bm, (ox + rng.uniform(-0.2, 0.2) * sw, oy, top_z + 0.22), (sw * 0.34, sd * 0.34, 0.44))
    elif rng.random() < 0.7:
        # Rooftop HVAC cluster
        add_box(bm, (ox - jw * 0.18, oy + jd * 0.12, z0 + jh + 0.36), (0.55, 0.45, 0.32))
        add_box(bm, (ox + jw * 0.18, oy - jd * 0.12, z0 + jh + 0.32), (0.42, 0.38, 0.24))


def add_callout_box(name, col, parent, center, size, mat_callout):
    bm = bmesh.new()
    add_box(bm, center, size)
    return bm_to_object(name, bm, col, parent=parent, material=mat_callout)


# ---------------------------------------------------------------------------
# Sector 1: FR — Saint-Etienne (Urban Truss Canopy & Courtyard Canyons)
# ---------------------------------------------------------------------------

def build_sector_fr(mats):
    col = ensure_collection("Sector_FR")
    root = create_empty("Sector_FR", col)
    add_plinth(col, root, "FR", mats["plinth"])

    # Terrain_FR: stepped plaza & recessed courtyard terrace
    bm_t = bmesh.new()
    add_box(bm_t, (0.0, 0.0, 0.08), (35.6, 35.6, 0.16))
    # Raised esplanade along La Platine
    add_box(bm_t, (-2.5, 4.0, 0.28), (24.0, 10.5, 0.24))
    add_box(bm_t, (-2.5, 4.0, 0.44), (22.6, 9.2, 0.16))
    # Courtyard stepped terrace on south side
    add_box(bm_t, (2.0, -7.5, 0.22), (16.0, 11.0, 0.16))
    bm_to_object("Terrain_FR", bm_t, col, parent=root, material=mats["terrain"])

    # Landmark_FR_Platine: long modular sawtooth space-frame truss hall
    bm_l = bmesh.new()
    hall_cx, hall_cy = -2.5, 4.0
    hall_len, hall_w = 20.0, 7.2
    # Lower glass-box gallery podium (set back under cantilevered roof)
    add_box(bm_l, (hall_cx, hall_cy, 1.9), (16.8, 5.4, 2.8))
    # Main cantilevered roof deck
    add_box(bm_l, (hall_cx, hall_cy, 4.15), (hall_len, hall_w, 0.35), bevel=0.06)
    # Perimeter colonnade columns
    for i in range(9):
        x = hall_cx - 9.2 + i * 2.3
        add_cylinder(bm_l, (x, hall_cy - 3.1, 2.25), 0.16, 3.6, segments=10)
        add_cylinder(bm_l, (x, hall_cy + 3.1, 2.25), 0.16, 3.6, segments=10)
    # 7-bay sawtooth triangular roof truss ribs + purlins
    bay_count = 7
    bay_w = hall_len / bay_count
    for b in range(bay_count):
        bx = hall_cx - hall_len * 0.5 + (b + 0.5) * bay_w
        add_pitched_prism(bm_l, bx, hall_cy, 4.32, bay_w * 0.92, hall_w * 0.94, 1.65)
        # Exposed ridge truss struts
        p_left = (bx - bay_w * 0.45, hall_cy - 3.3, 4.32)
        p_peak = (bx, hall_cy - 3.3, 6.05)
        p_right = (bx + bay_w * 0.45, hall_cy - 3.3, 4.32)
        add_strut(bm_l, p_left, p_peak, 0.12)
        add_strut(bm_l, p_right, p_peak, 0.12)
    # Longitudinal skylight spine beam
    add_box(bm_l, (hall_cx, hall_cy, 6.05), (hall_len * 0.96, 0.28, 0.28))
    # Curtain-wall vertical mullions along lower podium
    for mx in range(-8, 9, 2):
        add_box(bm_l, (hall_cx + mx, hall_cy - 2.75, 1.9), (0.12, 0.14, 2.75))
        add_box(bm_l, (hall_cx + mx, hall_cy + 2.75, 1.9), (0.12, 0.14, 2.75))
    bm_to_object("Landmark_FR_Platine", bm_l, col, parent=root, material=mats["landmark"])

    # Util_FR_Observatoire: 15.5m open lattice observation tower
    bm_u = bmesh.new()
    tx, ty = 11.2, 5.8
    # Concrete base plinth
    add_box(bm_u, (tx, ty, 0.7), (3.4, 3.4, 1.4), bevel=0.08)
    # 4 tapered corner legs + 5 X-braced lattice bays up to Z = 13.0m
    levels = [1.4, 3.7, 6.0, 8.3, 10.6, 13.0]
    radii = [1.35, 1.22, 1.10, 0.98, 0.88, 0.80]
    for lv in range(len(levels) - 1):
        z0, z1 = levels[lv], levels[lv + 1]
        r0, r1 = radii[lv], radii[lv + 1]
        c0 = [(tx + sx * r0, ty + sy * r0, z0) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        c1 = [(tx + sx * r1, ty + sy * r1, z1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for k in range(4):
            kn = (k + 1) % 4
            add_strut(bm_u, c0[k], c1[k], 0.16)
            add_strut(bm_u, c1[k], c1[kn], 0.11)
            add_strut(bm_u, c0[k], c1[kn], 0.09)
            add_strut(bm_u, c0[kn], c1[k], 0.09)
    # Cantilevered hexagonal observation deck + parapet + spire
    add_cylinder(bm_u, (tx, ty, 13.35), 2.35, 0.55, segments=6)
    add_cylinder(bm_u, (tx, ty, 14.15), 2.15, 1.05, segments=6)
    add_cylinder(bm_u, (tx, ty, 14.85), 2.45, 0.35, segments=6)
    add_cone(bm_u, (tx, ty, 15.65), 0.16, 0.03, 1.4, segments=8)
    bm_to_object("Util_FR_Observatoire", bm_u, col, parent=root, material=mats["landmark"])

    # Struct_FR_Blocks: dense miniature courtyard & boulevard blocks with seeded variation
    rng_fr = random.Random(101)
    bm_s = bmesh.new()
    fr_blocks = [
        # West & East courtyard rows (dense small footprints with alleys)
        (-13.8, -13.5, 3.4, 3.6, 4.4, True), (-9.6, -13.5, 3.6, 3.4, 5.2, True),
        (-5.2, -13.5, 3.8, 3.6, 4.8, False), (-0.8, -13.5, 3.4, 3.4, 3.9, True),
        (3.6, -13.5, 3.8, 3.6, 5.0, True), (8.2, -13.5, 3.6, 3.4, 4.6, False),
        (13.2, -13.5, 3.8, 3.8, 6.2, True),
        (-13.8, -8.6, 3.6, 4.0, 5.6, True), (-9.4, -8.6, 3.2, 3.6, 4.2, False),
        (9.6, -8.6, 3.4, 3.8, 5.8, True), (13.8, -8.6, 3.6, 4.2, 6.6, True),
        (-13.8, -4.2, 3.4, 3.2, 4.6, False), (13.8, -4.2, 3.4, 3.4, 5.4, True),
        # North avenue behind La Platine
        (-14.2, 12.6, 3.2, 3.8, 4.8, True), (-10.2, 12.8, 3.4, 3.6, 5.6, True),
        (-6.2, 12.6, 3.2, 3.4, 4.2, False), (-2.2, 12.8, 3.6, 3.6, 5.0, True),
        (1.8, 12.6, 3.4, 3.8, 4.5, False), (5.8, 12.8, 3.6, 3.4, 5.4, True),
        (9.8, 12.6, 3.2, 3.6, 6.2, True), (14.0, 12.6, 3.6, 3.8, 7.0, True),
        # Interior courtyard pavilions & kiosks
        (-3.0, -7.2, 3.2, 2.6, 2.4, False), (2.4, -7.2, 3.6, 2.8, 2.8, True),
        (-14.2, 3.6, 3.0, 4.6, 4.2, True),
    ]
    for cx, cy, w, d, h, setback in fr_blocks:
        add_detailed_building(bm_s, rng_fr, cx, cy, 0.16, w, d, h, style="fr", setback=setback)
    # Street avenue trees along boulevard (Y = -0.2 & Y = -3.4) with seeded variation
    for tx_tree in (-13.0, -8.5, -4.0, 0.5, 5.0, 9.5, 14.0):
        th = rng_fr.uniform(1.2, 1.8)
        tr = rng_fr.uniform(0.62, 0.92)
        add_cylinder(bm_s, (tx_tree + rng_fr.uniform(-0.2, 0.2), -3.4, 0.7), 0.11, 1.1, segments=6)
        add_cone(bm_s, (tx_tree + rng_fr.uniform(-0.2, 0.2), -3.4, 1.55), tr, 0.08, th, segments=8)
    # Tramway rails & overhead catenary portal gantries along Y = -1.6
    for ry in (-1.95, -1.25):
        add_box(bm_s, (0.0, ry, 0.19), (35.2, 0.08, 0.06))
    for gx in (-12.0, -4.0, 4.0, 12.0):
        add_cylinder(bm_s, (gx, -2.55, 1.25), 0.07, 2.2, segments=8)
        add_cylinder(bm_s, (gx, -0.65, 1.25), 0.07, 2.2, segments=8)
        add_box(bm_s, (gx, -1.6, 2.32), (0.10, 2.0, 0.10))
    # Courtyard planter boxes & streetlamps
    for lx in (-6.5, -1.5, 3.5, 8.5):
        add_box(bm_s, (lx, -5.2, 0.35), (1.3, 0.65, 0.36))
        add_cylinder(bm_s, (lx, -0.2, 1.15), 0.06, 2.0, segments=6)
        add_box(bm_s, (lx, -0.4, 2.15), (0.18, 0.45, 0.08))
    bm_to_object("Struct_FR_Blocks", bm_s, col, parent=root, material=mats["struct"])

    # Anim_FR_Tram: articulated 2-car tramway gliding along Y = -1.6m
    bm_tr = bmesh.new()
    for ox in (-2.0, 2.0):
        add_box(bm_tr, (ox, 0.0, 0.52), (3.4, 1.15, 0.92), bevel=0.12)
        add_box(bm_tr, (ox, 0.0, 1.05), (2.4, 0.65, 0.18))
    add_box(bm_tr, (0.0, 0.0, 0.48), (0.7, 0.85, 0.76))
    tram = bm_to_object("Anim_FR_Tram", bm_tr, col, parent=root, material=mats["landmark"])
    animate_linear_loop(tram, (-24.0, -1.6, 0.16), (24.0, -1.6, 0.16), 1, 240)

    add_callout_box("Callout_LA_PLATINE", col, root, (hall_cx, hall_cy, 3.2), (20.8, 7.8, 6.4), mats["callout"])
    return root


# ---------------------------------------------------------------------------
# Sector 2: FI — Joensuu (Nordic Lakeland Relief & Photonics Campus)
# ---------------------------------------------------------------------------

def fi_terrain_height(x, y):
    """Smooth continuous Nordic hill profile carved by a diagonal lake channel."""
    # Diagonal river channel center line: y - 0.55*x + 1.5 = 0
    dist_channel = abs(y - 0.55 * x + 1.5) / math.sqrt(1.0 + 0.55 * 0.55)
    # Smooth rolling hills on both banks
    hill_nw = 5.4 * math.exp(-((x + 8.5) ** 2 + (y - 8.5) ** 2) / 92.0)
    hill_se = 4.6 * math.exp(-((x - 9.5) ** 2 + (y + 9.0) ** 2) / 105.0)
    hill_ne = 3.2 * math.exp(-((x - 10.0) ** 2 + (y - 9.5) ** 2) / 70.0)
    undulation = 0.55 * math.sin(x * 0.22) * math.cos(y * 0.20) + 0.35 * math.cos((x + y) * 0.16)
    base_h = 0.75 + hill_nw + hill_se + hill_ne + undulation
    # Carve channel smoothly down to -0.65m
    if dist_channel < 4.6:
        t = dist_channel / 4.6
        smooth = t * t * (3.0 - 2.0 * t)
        return -0.65 * (1.0 - smooth) + base_h * smooth
    return base_h


def build_sector_fi(mats):
    col = ensure_collection("Sector_FI")
    root = create_empty("Sector_FI", col)
    add_plinth(col, root, "FI", mats["plinth"])

    # Terrain_FI_Hills: 44x44 continuous smooth terrain grid + skirt down to Z=0
    bm_t = bmesh.new()
    n = 44
    span = 35.6
    half = span * 0.5
    grid = []
    for iy in range(n + 1):
        row = []
        y = -half + span * (iy / n)
        for ix in range(n + 1):
            x = -half + span * (ix / n)
            z = max(-0.65, fi_terrain_height(x, y))
            row.append(bm_t.verts.new((x, y, z)))
        grid.append(row)
    for iy in range(n):
        for ix in range(n):
            bm_t.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
    # Close perimeter skirt down to Z = -0.15 so terrain is watertight for depth pass
    bm_t.verts.ensure_lookup_table()
    border_loops = [
        [grid[0][ix] for ix in range(n + 1)],
        [grid[iy][n] for iy in range(n + 1)],
        [grid[n][ix] for ix in range(n, -1, -1)],
        [grid[iy][0] for iy in range(n, -1, -1)],
    ]
    for loop in border_loops:
        bot = [bm_t.verts.new((v.co.x, v.co.y, -0.15)) for v in loop]
        for k in range(len(loop) - 1):
            bm_t.faces.new((loop[k], bot[k], bot[k + 1], loop[k + 1]))
    bm_to_object("Terrain_FI_Hills", bm_t, col, parent=root, material=mats["terrain"])

    # Water_FI_Channel: raised slightly above Plinth_FI top (Z=0.0) to eliminate coplanar Z-fighting
    bm_w = bmesh.new()
    add_box(bm_w, (0.0, -1.5, 0.03), (35.2, 8.6, 0.06), rot_z=math.atan(0.55))
    bm_to_object("Water_FI_Channel", bm_w, col, parent=root, material=mats["water"])

    # Util_FI_Bridge: twin-rib parabolic steel arch bridge spanning the channel
    bm_b = bmesh.new()
    bridge_angle = math.atan(0.55) + math.pi * 0.5  # perpendicular to channel
    bx, by = 0.5, -1.2
    span_len = 13.2
    deck_w = 3.2
    deck_z = 2.65
    # Deck slab + side curbs
    add_box(bm_b, (bx, by, deck_z), (span_len, deck_w, 0.36), rot_z=bridge_angle, bevel=0.04)
    # 2 abutments anchored into banks
    dir_v = Vector((math.cos(bridge_angle), math.sin(bridge_angle), 0.0))
    perp_v = Vector((-math.sin(bridge_angle), math.cos(bridge_angle), 0.0))
    for end_s in (-1.0, 1.0):
        abut = Vector((bx, by, 1.3)) + dir_v * (end_s * (span_len * 0.5 - 0.55))
        add_box(bm_b, abut, (1.4, deck_w + 0.5, 2.7), rot_z=bridge_angle)
    # Twin parabolic steel arch ribs + vertical hanger cables
    arch_segs = 14
    arch_h = 3.6
    for side_s in (-1.0, 1.0):
        pts = []
        for s in range(arch_segs + 1):
            u = -1.0 + 2.0 * (s / arch_segs)  # -1 .. +1
            z = deck_z + arch_h * (1.0 - u * u)
            p = Vector((bx, by, z)) + dir_v * (u * span_len * 0.46) + perp_v * (side_s * (deck_w * 0.44))
            pts.append(p)
        for s in range(arch_segs):
            add_strut(bm_b, pts[s], pts[s + 1], 0.22)
        for s in range(2, arch_segs - 1, 2):
            p_top = pts[s]
            p_deck = Vector((p_top.x, p_top.y, deck_z + 0.15))
            add_strut(bm_b, p_top, p_deck, 0.08)
    # Cross-bracing between twin arches at crown
    for u in (-0.35, 0.0, 0.35):
        z = deck_z + arch_h * (1.0 - u * u)
        pL = Vector((bx, by, z)) + dir_v * (u * span_len * 0.46) - perp_v * (deck_w * 0.44)
        pR = Vector((bx, by, z)) + dir_v * (u * span_len * 0.46) + perp_v * (deck_w * 0.44)
        add_strut(bm_b, pL, pR, 0.14)
    # Bridge deck guardrails & lamp posts
    for side_s in (-1.0, 1.0):
        rail_p = Vector((bx, by, deck_z + 0.42)) + perp_v * (side_s * (deck_w * 0.47))
        add_box(bm_b, rail_p, (span_len * 0.94, 0.08, 0.10), rot_z=bridge_angle)
        for u in (-0.38, 0.0, 0.38):
            lp = Vector((bx, by, deck_z + 0.78)) + dir_v * (u * span_len * 0.46) + perp_v * (side_s * (deck_w * 0.47))
            add_cylinder(bm_b, lp, 0.05, 1.25, segments=6)
    bm_to_object("Util_FI_Bridge", bm_b, col, parent=root, material=mats["landmark"])

    # Struct_FI_Campus: dense stepped Nordic campus pavilions, boathouses & pine groves
    rng_fi = random.Random(202)
    bm_s = bmesh.new()
    pavilions = [
        (-9.0, 8.6, 4.6, 3.2, 3.4, 0.15), (-4.0, 11.2, 3.8, 2.8, 3.0, 0.15),
        (-12.6, 5.2, 3.6, 3.2, 3.2, 0.15), (-11.2, 1.0, 4.2, 3.0, 2.8, 0.15),
        (-13.8, 10.6, 3.4, 3.4, 3.8, 0.15), (-6.2, 4.8, 3.2, 2.6, 2.4, 0.15),
        (8.6, -7.8, 4.8, 3.4, 3.8, -0.22), (13.4, -5.6, 3.6, 3.0, 3.2, -0.22),
        (11.4, -1.6, 3.8, 3.0, 3.0, -0.22), (6.2, -12.2, 4.0, 3.2, 3.4, -0.22),
        (11.6, -11.8, 4.2, 3.4, 4.0, -0.22), (12.2, 10.6, 4.0, 3.2, 3.2, -0.1),
        (7.6, 12.2, 3.4, 2.8, 2.6, -0.1), (-11.8, -12.6, 3.8, 3.0, 2.8, 0.2),
    ]
    for cx, cy, w, d, h, rz in pavilions:
        jh = h * rng_fi.uniform(0.86, 1.18)
        jrz = rz + rng_fi.uniform(-0.08, 0.08)
        z0 = max(0.2, fi_terrain_height(cx, cy) - 0.5)
        add_box(bm_s, (cx, cy, z0 + jh * 0.5), (w, d, jh), rot_z=jrz, bevel=0.05)
        add_box(bm_s, (cx, cy, z0 + jh * 0.52), (w + 0.14, d + 0.14, 0.14), rot_z=jrz)
        add_pitched_prism(bm_s, cx, cy, z0 + jh, w + 0.4, d + 0.4, rng_fi.uniform(0.95, 1.35), rot_z=jrz)
        if rng_fi.random() < 0.6:
            add_box(bm_s, (cx + rng_fi.uniform(-0.4, 0.4), cy, z0 + jh + 0.85), (0.55, 0.55, 0.8), rot_z=jrz)
    add_box(bm_s, (-10.2, 4.8, 5.2), (1.8, 3.6, 1.2), rot_z=0.15)
    # Nordic pine clusters across hills with seeded scale/position jitter
    pine_coords = [
        (-15, 14), (-11, 14.5), (-7, 14), (-15, -2), (-14, -6), (-9, -14),
        (3, 14.5), (9, 7), (14.5, 6), (4, -14.5), (15, -13), (15, 13.5),
        (-13.5, 12.5), (-5.5, 13.8), (-12.5, -9.5), (-6.5, -13.2),
        (5.5, 13.5), (11.5, 8.2), (14.2, 2.5), (8.5, -14.0), (14.0, -9.5),
    ]
    for px, py in pine_coords:
        jx = px + rng_fi.uniform(-0.45, 0.45)
        jy = py + rng_fi.uniform(-0.45, 0.45)
        sc = rng_fi.uniform(0.8, 1.35)
        pz = max(0.2, fi_terrain_height(jx, jy))
        add_cone(bm_s, (jx, jy, pz + 0.85 * sc), 0.72 * sc, 0.08, 1.8 * sc, segments=7)
        add_cone(bm_s, (jx, jy, pz + 1.7 * sc), 0.52 * sc, 0.05, 1.45 * sc, segments=7)
    # Timber lakeside pier & mooring bollards extending into channel
    pier_x, pier_y = -6.2, -3.6
    add_box(bm_s, (pier_x, pier_y, 0.28), (1.8, 4.2, 0.16), rot_z=-0.45)
    for py_off in (-1.4, 0.0, 1.4):
        add_cylinder(bm_s, (pier_x + py_off * 0.4, pier_y + py_off * 0.9, 0.12), 0.10, 0.7, segments=6)
    bm_to_object("Struct_FI_Campus", bm_s, col, parent=root, material=mats["struct"])

    # Anim_FI_Boat: survey boat cruising diagonally along Water_FI_Channel under the arch bridge
    bm_bt = bmesh.new()
    ch_ang = math.atan(0.55)
    add_box(bm_bt, (0.0, 0.0, 0.24), (3.2, 1.05, 0.42), rot_z=ch_ang, bevel=0.14)
    add_box(bm_bt, (-0.35 * math.cos(ch_ang), -0.35 * math.sin(ch_ang), 0.62), (1.2, 0.72, 0.45), rot_z=ch_ang, bevel=0.06)
    boat = bm_to_object("Anim_FI_Boat", bm_bt, col, parent=root, material=mats["landmark"])
    ch_dir = Vector((math.cos(ch_ang), math.sin(ch_ang), 0.0))
    ch_mid = Vector((0.0, -1.5, 0.02))
    animate_linear_loop(boat, ch_mid - ch_dir * 24.0, ch_mid + ch_dir * 24.0, 1, 240)

    add_callout_box("Callout_ARCH_BRIDGE", col, root, (bx, by, 3.6), (8.0, 14.0, 6.5), mats["callout"])
    return root


# ---------------------------------------------------------------------------
# Sector 3: JP — Toyohashi (High-Density Towers, Shinkansen Viaduct & Silos)
# ---------------------------------------------------------------------------

def build_sector_jp(mats):
    col = ensure_collection("Sector_JP")
    root = create_empty("Sector_JP", col)
    add_plinth(col, root, "JP", mats["plinth"])

    # Terrain_JP: urban block pads & railway corridor datum
    bm_t = bmesh.new()
    add_box(bm_t, (0.0, 0.0, 0.08), (35.6, 35.6, 0.16))
    # Raised urban sidewalk blocks
    for cx, cy, w, d in ((-9.5, 9.5, 13.5, 13.0), (10.0, 9.5, 12.5, 13.0), (-9.5, -9.5, 13.5, 13.0), (10.0, -9.5, 12.5, 13.0)):
        add_box(bm_t, (cx, cy, 0.22), (w, d, 0.14))
    bm_to_object("Terrain_JP", bm_t, col, parent=root, material=mats["terrain"])

    # Struct_JP_Towers: dense miniature Tokyo/Toyohashi urban blocks with seeded facade & roof variety
    rng_jp = random.Random(303)
    bm_s = bmesh.new()
    towers = [
        # NW district
        (-13.8, 13.8, 3.4, 3.4, 14.6, True), (-9.2, 14.0, 3.2, 3.0, 10.8, False),
        (-4.6, 13.6, 3.4, 3.4, 12.4, True), (-14.0, 9.2, 3.2, 3.4, 9.6, False),
        (-9.4, 9.2, 3.8, 3.6, 15.4, True), (-4.6, 9.0, 3.0, 3.2, 8.4, False),
        (-13.8, 4.8, 3.2, 3.0, 7.2, False), (-9.2, 4.8, 3.4, 3.2, 11.2, False),
        (-4.4, 4.8, 3.2, 3.0, 6.8, False),
        # NE district
        (4.6, 13.8, 3.4, 3.4, 11.6, False), (9.4, 13.8, 3.8, 3.6, 14.8, True),
        (14.0, 13.6, 3.2, 3.4, 9.8, False), (4.6, 9.2, 3.2, 3.2, 8.6, False),
        (9.4, 9.2, 3.6, 3.4, 13.2, True), (14.0, 9.2, 3.4, 3.4, 11.0, False),
        (4.8, 4.6, 3.0, 3.0, 6.4, False), (9.6, 4.6, 3.4, 3.2, 9.8, False),
        (14.0, 4.6, 3.2, 3.0, 7.8, False),
        # SW district
        (-13.8, -5.8, 3.4, 3.2, 9.2, False), (-9.2, -5.8, 3.6, 3.4, 12.6, True),
        (-4.6, -5.8, 3.0, 3.0, 7.4, False), (-13.8, -10.4, 3.6, 3.4, 13.8, True),
        (-9.2, -10.4, 3.2, 3.2, 8.8, False), (-4.6, -10.4, 3.4, 3.2, 10.6, False),
        (-13.8, -14.6, 3.2, 2.8, 6.6, False), (-9.2, -14.6, 3.4, 2.8, 8.2, False),
        (-4.6, -14.6, 3.2, 2.8, 5.8, False),
    ]
    for cx, cy, w, d, h, hero in towers:
        add_box(bm_s, (cx, cy, 1.3), (w + 0.45, d + 0.45, 2.2), bevel=0.04)
        add_detailed_building(bm_s, rng_jp, cx, cy, 0.2, w, d, h, style="jp", setback=hero)
    # Shipping container stacks near SE silo terminal
    for ox, oy, oz in ((3.6, -6.2, 0.65), (3.6, -8.2, 0.65), (3.6, -6.2, 1.65), (14.8, -5.8, 0.65), (14.8, -7.8, 0.65)):
        add_box(bm_s, (ox, oy, oz), (2.4, 1.1, 0.95))
    # Port gantry frame spanning container yard
    add_box(bm_s, (3.6, -7.2, 2.9), (0.35, 3.6, 4.6))
    add_box(bm_s, (6.2, -7.2, 2.9), (0.35, 3.6, 4.6))
    add_box(bm_s, (4.9, -7.2, 5.2), (3.4, 0.45, 0.45))
    bm_to_object("Struct_JP_Towers", bm_s, col, parent=root, material=mats["struct"])

    # Util_JP_Viaduct: elevated Shinkansen viaduct at Z = 6.0m (train separated into Anim_JP_Train)
    bm_v = bmesh.new()
    v_ang = -0.24
    v_dir = Vector((math.cos(v_ang), math.sin(v_ang), 0.0))
    v_perp = Vector((-math.sin(v_ang), math.cos(v_ang), 0.0))
    vc = Vector((0.0, -0.4, 6.0))
    v_len = 35.6
    add_box(bm_v, vc, (v_len, 4.4, 0.95), rot_z=v_ang, bevel=0.05)
    for s in (-1.0, 1.0):
        add_box(bm_v, vc + v_perp * (s * 2.05) + Vector((0, 0, 0.85)), (v_len, 0.26, 0.95), rot_z=v_ang)
        add_box(bm_v, vc + v_perp * (s * 0.85) + Vector((0, 0, 0.52)), (v_len, 0.14, 0.12), rot_z=v_ang)
    for t in (-13.0, -6.5, 0.0, 6.5, 13.0):
        p = vc + v_dir * t
        add_box(bm_v, (p.x, p.y, 2.75), (1.1, 1.5, 5.5), rot_z=v_ang, bevel=0.05)
        add_box(bm_v, (p.x, p.y, 5.25), (1.2, 3.8, 0.75), rot_z=v_ang)
        # Overhead catenary mast & cross-arm
        add_box(bm_v, p + v_perp * 1.95 + Vector((0, 0, 2.15)), (0.14, 0.14, 2.6), rot_z=v_ang)
        add_box(bm_v, p + Vector((0, 0, 3.35)), (0.12, 3.9, 0.12), rot_z=v_ang)
    bm_to_object("Util_JP_Viaduct", bm_v, col, parent=root, material=mats["landmark"])

    # Anim_JP_Train: 3-car aerodynamic Shinkansen gliding across viaduct & clipping cleanly at plinth edges
    bm_tr = bmesh.new()
    for car_idx, offset in enumerate((-6.0, 0.0, 6.0)):
        cp = v_dir * offset
        add_box(bm_tr, cp, (5.4, 1.35, 1.45), rot_z=v_ang, bevel=0.16)
        if car_idx == 2:
            nose = cp + v_dir * 3.3 + Vector((0, 0, -0.16))
            add_cone(bm_tr, nose, 0.68, 0.12, 1.5, segments=12, rot=(0.0, math.pi * 0.5, v_ang))
    train = bm_to_object("Anim_JP_Train", bm_tr, col, parent=root, material=mats["landmark"])
    track_base = vc + v_perp * 0.85 + Vector((0.0, 0.0, 1.22))
    animate_linear_loop(train, track_base - v_dir * 27.0, track_base + v_dir * 27.0, 1, 240)

    # Util_JP_Silos: 4 cylindrical industrial silos + dome caps + overhead pipe bridge
    bm_si = bmesh.new()
    silos = [
        (7.2, -9.2, 2.0, 8.6),
        (12.0, -9.2, 2.0, 8.6),
        (7.2, -13.6, 1.75, 6.8),
        (12.0, -13.6, 1.75, 6.8),
    ]
    for sx, sy, r, h in silos:
        add_cylinder(bm_si, (sx, sy, h * 0.5 + 0.2), r, h, segments=24)
        # Conical dome cap + top hatch
        add_cone(bm_si, (sx, sy, h + 0.65), r * 1.03, r * 0.35, 0.9, segments=24)
        add_cylinder(bm_si, (sx, sy, h + 1.25), r * 0.35, 0.35, segments=16)
        # Structural ring bands
        for bz in (h * 0.35, h * 0.7):
            add_cylinder(bm_si, (sx, sy, bz), r + 0.08, 0.16, segments=24)
    # Overhead connecting pipe bridges & catwalk
    add_box(bm_si, (9.6, -9.2, 7.6), (4.8, 0.85, 0.55))
    add_box(bm_si, (9.6, -13.6, 6.0), (4.8, 0.85, 0.55))
    add_box(bm_si, (7.2, -11.4, 6.4), (0.85, 4.4, 0.55))
    bm_to_object("Util_JP_Silos", bm_si, col, parent=root, material=mats["landmark"])

    add_callout_box("Callout_VIADUCT_01", col, root, (0.0, -0.4, 4.4), (24.0, 7.2, 8.4), mats["callout"])
    return root


# ---------------------------------------------------------------------------
# Sector 4: BE — Leuven (Stepped Gables Plaza & Library Belfry Spire)
# ---------------------------------------------------------------------------

def add_flemish_gable_house(bm, cx, cy, w, d, wall_h, roof_h, rot_z=0.0):
    """Historic pitched-roof house with 5-tier Flemish stepped gable facades & dormers."""
    add_box(bm, (cx, cy, wall_h * 0.5 + 0.16), (w, d, wall_h), rot_z=rot_z)
    add_pitched_prism(bm, cx, cy, wall_h + 0.16, w, d, roof_h, rot_z=rot_z)
    # Stepped gable parapets on both front and back ends
    dir_y = Vector((-math.sin(rot_z), math.cos(rot_z), 0.0))
    steps = 5
    for end_s in (-1.0, 1.0):
        for st in range(steps):
            frac = st / steps
            sw = w * (1.0 - frac * 0.82)
            sh = roof_h / steps + 0.18
            sz = wall_h + 0.16 + (st + 0.5) * (roof_h / steps)
            p = Vector((cx, cy, sz)) + dir_y * (end_s * (d * 0.5 + 0.06))
            add_box(bm, p, (sw, 0.26, sh), rot_z=rot_z)
    # Two roof dormers
    dir_x = Vector((math.cos(rot_z), math.sin(rot_z), 0.0))
    for side_s in (-1.0, 1.0):
        dp = Vector((cx, cy, wall_h + roof_h * 0.45)) + dir_x * (side_s * w * 0.28)
        add_box(bm, dp, (0.85, 1.15, 1.0), rot_z=rot_z)


def build_sector_be(mats):
    col = ensure_collection("Sector_BE")
    root = create_empty("Sector_BE", col)
    add_plinth(col, root, "BE", mats["plinth"])

    # Terrain_BE_Plaza: historic square with stepped circular fountain dais
    bm_t = bmesh.new()
    add_box(bm_t, (0.0, 0.0, 0.08), (35.6, 35.6, 0.16))
    add_cylinder(bm_t, (-2.0, -1.5, 0.24), 4.6, 0.18, segments=24)
    add_cylinder(bm_t, (-2.0, -1.5, 0.42), 3.2, 0.18, segments=24)
    add_cylinder(bm_t, (-2.0, -1.5, 0.85), 1.1, 0.72, segments=16)
    bm_to_object("Terrain_BE_Plaza", bm_t, col, parent=root, material=mats["terrain"])

    # Landmark_BE_Belfry: 16.5m Library Belfry tower with buttresses, lantern & spire
    bm_l = bmesh.new()
    bx, by = 8.4, 2.2
    # Main library wing base flanking the tower
    add_box(bm_l, (bx + 2.8, by, 3.2), (6.4, 15.6, 6.2), bevel=0.06)
    add_pitched_prism(bm_l, bx + 2.8, by, 6.3, 6.4, 15.6, 3.2)
    # Central square belfry shaft (0m to 10.5m)
    add_box(bm_l, (bx, by, 5.25), (4.4, 4.4, 10.5), bevel=0.08)
    # 4 corner buttresses
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_box(bm_l, (bx + sx * 2.15, by + sy * 2.15, 4.4), (0.65, 0.65, 8.8))
    # Cornice bands + clock tier (10.5m to 12.6m)
    add_box(bm_l, (bx, by, 10.55), (4.9, 4.9, 0.42))
    add_box(bm_l, (bx, by, 11.65), (3.9, 3.9, 1.9), bevel=0.05)
    # 4 clock medallions
    for dx, dy, rot in ((2.0, 0, (0, math.pi * 0.5, 0)), (-2.0, 0, (0, math.pi * 0.5, 0)), (0, 2.0, (math.pi * 0.5, 0, 0)), (0, -2.0, (math.pi * 0.5, 0, 0))):
        add_cylinder(bm_l, (bx + dx, by + dy, 11.7), 0.72, 0.16, segments=16, rot=rot)
    # Octagonal belfry lantern + Gothic spire up to 16.6m + corner pinnacles & finial
    add_cylinder(bm_l, (bx, by, 13.45), 1.65, 1.7, segments=8)
    add_cone(bm_l, (bx, by, 15.45), 1.55, 0.06, 2.5, segments=8)
    add_cylinder(bm_l, (bx, by, 17.05), 0.05, 0.9, segments=6)
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_cone(bm_l, (bx + sx * 1.85, by + sy * 1.85, 11.45), 0.26, 0.04, 1.4, segments=6)
    bm_to_object("Landmark_BE_Belfry", bm_l, col, parent=root, material=mats["landmark"])

    # Struct_BE_Gables: dense medieval stepped-gable townhouses with seeded variation
    rng_be = random.Random(404)
    bm_s = bmesh.new()
    for idx, y in enumerate((-13.2, -9.2, -5.2, -1.2, 2.8, 6.8, 10.8, 14.4)):
        h = (3.8 + (idx % 3) * 0.75) * rng_be.uniform(0.88, 1.15)
        rh = (2.1 + (idx % 2) * 0.55) * rng_be.uniform(0.9, 1.12)
        add_flemish_gable_house(bm_s, -13.6, y, 3.2 * rng_be.uniform(0.92, 1.08), 3.6, h, rh, rot_z=math.pi * 0.5)
        if idx in (1, 2, 4, 6):
            add_flemish_gable_house(bm_s, -8.8, y, 2.8, 3.2, h * 0.85, 1.9, rot_z=math.pi * 0.5)
    for idx, x in enumerate((-9.2, -5.2, -1.2, 2.8, 6.8)):
        h = (4.2 + (idx % 2) * 0.85) * rng_be.uniform(0.9, 1.14)
        add_flemish_gable_house(bm_s, x, 13.8, 3.2, 3.8, h, rng_be.uniform(2.0, 2.5), rot_z=0.0)
    for idx, x in enumerate((-9.2, -5.2, -1.2, 2.8, 6.8, 10.8, 14.4)):
        h = (3.8 + ((idx + 1) % 3) * 0.7) * rng_be.uniform(0.9, 1.14)
        add_flemish_gable_house(bm_s, x, -13.8, 3.2, 3.8, h, rng_be.uniform(1.9, 2.4), rot_z=math.pi)
    # Market guild pavilion & perimeter plaza bollards around fountain square
    add_flemish_gable_house(bm_s, 1.8, 7.6, 4.2, 3.2, 3.2, 1.8, rot_z=0.0)
    for b_idx in range(8):
        ang = b_idx * (math.pi / 4.0)
        add_cylinder(bm_s, (-2.0 + math.cos(ang) * 5.2, -1.5 + math.sin(ang) * 5.2, 0.55), 0.11, 0.75, segments=6)
    bm_to_object("Struct_BE_Gables", bm_s, col, parent=root, material=mats["struct"])

    # Anim_BE_Traffic: electric plaza shuttle gliding along Y = -7.6m
    bm_bt = bmesh.new()
    add_box(bm_bt, (-1.1, 0.0, 0.45), (1.8, 1.05, 0.82), bevel=0.12)
    add_box(bm_bt, (1.1, 0.0, 0.45), (1.8, 1.05, 0.82), bevel=0.12)
    shuttle = bm_to_object("Anim_BE_Traffic", bm_bt, col, parent=root, material=mats["landmark"])
    animate_linear_loop(shuttle, (-24.0, -7.6, 0.16), (24.0, -7.6, 0.16), 1, 240)

    add_callout_box("Callout_BELFRY_SPIRE", col, root, (bx, by, 8.4), (5.6, 5.6, 16.8), mats["callout"])
    return root


# ---------------------------------------------------------------------------
# Hero Asset: Autonomous LiDAR Mapping Quadcopter (drone.blend)
# Front = +Y in Blender -> -Z Forward in Three.js (+Y Up export)
# ---------------------------------------------------------------------------

def apply_crisp_smooth(obj, angle_deg=38.0):
    """Shade smooth with EdgeSplit + WeightedNormal so beveled/cylindrical faces never smear normals."""
    for f in obj.data.polygons:
        f.use_smooth = True
    es = obj.modifiers.new("EdgeSplit", "EDGE_SPLIT")
    es.split_angle = math.radians(angle_deg)
    es.use_edge_angle = True
    wn = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    wn.keep_sharp = True


def build_drone_scene():
    reset_scene()
    add_outliner_notes([
        "NOTE_01 // Poly Budget: 5k-15k tris (max 25k) | Wingspan ~1.0m | Front = +Y",
        "NOTE_02 // Keep pivots at shafts: Rotor_FL/FR/RL/RR, Gimbal_Yaw, Gimbal_Pitch",
        "NOTE_03 // Apply Scale (1,1,1) | Join static parts to Drone_Body/Frame_Chassis | npm run export:spatial",
    ])
    col = ensure_collection("Drone")

    mat_shell = get_or_create_mat("Mat_Drone_Shell", (0.76, 0.80, 0.86, 1.0), metallic=0.25, roughness=0.30)
    mat_frame = get_or_create_mat("Mat_Drone_Carbon", (0.10, 0.12, 0.16, 1.0), metallic=0.40, roughness=0.46)
    mat_accent = get_or_create_mat("Mat_Drone_Accent", (0.51, 0.43, 0.96, 1.0), metallic=0.25, roughness=0.35)
    mat_rotor = get_or_create_mat("Mat_Drone_Rotor", (0.16, 0.20, 0.26, 1.0), metallic=0.20, roughness=0.35)
    mat_led = get_or_create_mat("Mat_Drone_LED", (0.22, 0.84, 1.0, 1.0), metallic=0.0, roughness=0.15)

    root = create_empty("Drone_Root", col, location=(0.0, 0.0, 0.0))

    # 1. Sculpted Aerodynamic Canopy (Drone_Body) — main fuselage + dorsal spine + nose brow
    bm = bmesh.new()
    # Fuselage loft stations along Y (tail -> nose): (y, half_w, z_bot, z_top, shoulder_pinch)
    stations = [
        (-0.23, 0.038, 0.014, 0.048),
        (-0.15, 0.088, 0.000, 0.072),
        (-0.03, 0.118, -0.010, 0.086),
        (0.09, 0.124, -0.008, 0.084),
        (0.18, 0.096, 0.004, 0.068),
        (0.245, 0.046, 0.018, 0.042),
    ]
    rings = []
    for sy, hw, zb, zt in stations:
        zm = 0.5 * (zb + zt)
        ring = [
            bm.verts.new((-hw * 0.68, sy, zt)),
            bm.verts.new((0.0, sy, zt + 0.012)),
            bm.verts.new((hw * 0.68, sy, zt)),
            bm.verts.new((hw, sy, zm + 0.004)),
            bm.verts.new((hw * 0.66, sy, zb)),
            bm.verts.new((0.0, sy, zb - 0.005)),
            bm.verts.new((-hw * 0.66, sy, zb)),
            bm.verts.new((-hw, sy, zm + 0.004)),
        ]
        rings.append(ring)
    n_ring = len(rings[0])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(n_ring):
            jn = (j + 1) % n_ring
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    body_obj = bm_to_object("Drone_Body", bm, col, parent=root, material=mat_shell)
    sub = body_obj.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 2
    sub.render_levels = 2
    for f in body_obj.data.polygons:
        f.use_smooth = True

    # Dorsal avionics deck + LiDAR dome + nose brow (part of shell contrast, crisp edges)
    bm_d = bmesh.new()
    # Raised dorsal battery/avionics cowl
    add_box(bm_d, (0.0, -0.02, 0.092), (0.115, 0.24, 0.024), bevel=0.009)
    # Top LiDAR optical puck + collar
    add_cylinder(bm_d, (0.0, 0.045, 0.108), 0.044, 0.018, segments=24)
    add_cylinder(bm_d, (0.0, 0.045, 0.120), 0.034, 0.010, segments=24)
    # Nose sensor brow hood
    add_box(bm_d, (0.0, 0.215, 0.044), (0.088, 0.045, 0.018), bevel=0.006)
    deck_obj = bm_to_object("Drone_Deck", bm_d, col, parent=root, material=mat_shell)
    apply_crisp_smooth(deck_obj, 38.0)

    # 2. Carbon Frame, Continuous Tapered Arms, Stepped Motor Pods & Landing Skids (Frame_Chassis)
    bm_f = bmesh.new()
    motor_coords = [
        (-0.34, 0.34),   # FL
        (0.34, 0.34),    # FR
        (-0.34, -0.34),  # RL
        (0.34, -0.34),   # RR
    ]
    for mx, my in motor_coords:
        sx = 1.0 if mx > 0 else -1.0
        sy = 1.0 if my > 0 else -1.0
        # Continuous 3-station lofted arm (shoulder -> mid elbow -> motor pod) with zero mid-arm seam
        arm_pts = [
            ((sx * 0.075, sy * 0.095, 0.022), 0.024, 0.016),
            ((mx * 0.58, my * 0.52, 0.038), 0.019, 0.013),
            ((mx * 0.94, my * 0.94, 0.048), 0.015, 0.011),
        ]
        arm_rings = []
        for (ax, ay, az), aw, ah in arm_pts:
            # Perpendicular horizontal vector in XY
            ang = math.atan2(my, mx) + math.pi * 0.5
            px, py = math.cos(ang) * aw, math.sin(ang) * aw
            arm_rings.append([
                bm_f.verts.new((ax - px * 0.7, ay - py * 0.7, az + ah)),
                bm_f.verts.new((ax + px * 0.7, ay + py * 0.7, az + ah)),
                bm_f.verts.new((ax + px, ay + py, az)),
                bm_f.verts.new((ax + px * 0.7, ay + py * 0.7, az - ah)),
                bm_f.verts.new((ax - px * 0.7, ay - py * 0.7, az - ah)),
                bm_f.verts.new((ax - px, ay - py, az)),
            ])
        for k in range(len(arm_rings) - 1):
            r0, r1 = arm_rings[k], arm_rings[k + 1]
            for j in range(6):
                jn = (j + 1) % 6
                bm_f.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
        bm_f.faces.new(list(reversed(arm_rings[0])))
        bm_f.faces.new(arm_rings[-1])

        # Stepped motor pod + cooling collar + under-motor landing strut + foot pad
        add_cylinder(bm_f, (mx, my, 0.056), 0.036, 0.040, segments=24)
        add_cylinder(bm_f, (mx, my, 0.032), 0.028, 0.016, segments=20)
        add_cylinder(bm_f, (mx, my, 0.079), 0.026, 0.010, segments=20)
        add_strut(bm_f, (mx, my, 0.024), (mx * 1.02, my * 0.96, -0.095), thickness=0.014)
        add_cylinder(bm_f, (mx * 1.02, my * 0.96, -0.098), 0.013, 0.010, segments=14)

    # Twin landing skids + angled support struts + end caps
    for sx in (-1.0, 1.0):
        add_strut(bm_f, (sx * 0.072, 0.11, -0.004), (sx * 0.145, 0.12, -0.152), thickness=0.013)
        add_strut(bm_f, (sx * 0.072, -0.11, -0.004), (sx * 0.145, -0.12, -0.152), thickness=0.013)
        add_cylinder(bm_f, (sx * 0.145, 0.0, -0.152), 0.011, 0.42, segments=14, rot=(math.pi * 0.5, 0.0, 0.0))
        add_cylinder(bm_f, (sx * 0.145, 0.21, -0.152), 0.013, 0.016, segments=14, rot=(math.pi * 0.5, 0.0, 0.0))
        add_cylinder(bm_f, (sx * 0.145, -0.21, -0.152), 0.013, 0.016, segments=14, rot=(math.pi * 0.5, 0.0, 0.0))

    # Side intake grilles on fuselage flanks
    for sx in (-1.0, 1.0):
        add_box(bm_f, (sx * 0.108, 0.08, 0.044), (0.018, 0.075, 0.018), bevel=0.004)

    bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces)
    frame_obj = bm_to_object("Frame_Chassis", bm_f, col, parent=root, material=mat_frame)
    apply_crisp_smooth(frame_obj, 38.0)

    # 3. Glowing Cyan Motor Hub Caps + Nose Sensor Bar + Dorsal LED Strip (LED_Accents)
    bm_led = bmesh.new()
    for mx, my in motor_coords:
        add_cylinder(bm_led, (mx, my, 0.094), 0.015, 0.012, segments=18)
    add_box(bm_led, (0.0, 0.242, 0.030), (0.056, 0.012, 0.010), bevel=0.003)
    add_box(bm_led, (0.0, -0.12, 0.104), (0.045, 0.014, 0.006), bevel=0.002)
    led_obj = bm_to_object("LED_Accents", bm_led, col, parent=root, material=mat_led)
    apply_crisp_smooth(led_obj, 38.0)

    # 4. 4 Rotors — each object origin MUST sit at its motor shaft center!
    rotor_specs = [
        ("Rotor_FL", (-0.34, 0.34, 0.085)),
        ("Rotor_FR", (0.34, 0.34, 0.085)),
        ("Rotor_RL", (-0.34, -0.34, 0.085)),
        ("Rotor_RR", (0.34, -0.34, 0.085)),
    ]
    for r_name, r_pos in rotor_specs:
        bm_r = bmesh.new()
        add_cylinder(bm_r, (0.0, 0.0, 0.0), 0.020, 0.015, segments=16)
        add_box(bm_r, (0.086, 0.0, 0.002), (0.156, 0.020, 0.003), rot_z=0.05, bevel=0.001)
        add_box(bm_r, (-0.086, 0.0, 0.002), (0.156, 0.020, 0.003), rot_z=0.05, bevel=0.001)
        r_obj = bm_to_object(r_name, bm_r, col, parent=root, material=mat_rotor, location=r_pos)
        apply_crisp_smooth(r_obj, 38.0)

    # 5. Gimbal_Yaw (origin at vertical yaw axis under nose)
    bm_gy = bmesh.new()
    add_cylinder(bm_gy, (0.0, 0.0, 0.0), 0.024, 0.020, segments=18)
    add_box(bm_gy, (0.0, 0.0, -0.016), (0.092, 0.022, 0.014), bevel=0.003)
    add_box(bm_gy, (-0.042, 0.0, -0.040), (0.012, 0.020, 0.054), bevel=0.002)
    add_box(bm_gy, (0.042, 0.0, -0.040), (0.012, 0.020, 0.054), bevel=0.002)
    gimbal_yaw = bm_to_object("Gimbal_Yaw", bm_gy, col, parent=root, material=mat_frame, location=(0.0, 0.13, -0.038))
    apply_crisp_smooth(gimbal_yaw, 38.0)

    # 6. Gimbal_Pitch (child of Gimbal_Yaw, origin at horizontal pitch axis, facing +Y = Three.js -Z)
    bm_gp = bmesh.new()
    add_cylinder(bm_gp, (0.0, 0.005, 0.0), 0.034, 0.068, segments=24, rot=(math.pi * 0.5, 0.0, 0.0))
    add_cylinder(bm_gp, (0.0, 0.042, 0.0), 0.027, 0.024, segments=24, rot=(math.pi * 0.5, 0.0, 0.0))
    add_cylinder(bm_gp, (0.0, 0.054, 0.0), 0.023, 0.008, segments=24, rot=(math.pi * 0.5, 0.0, 0.0))
    gimbal_pitch = bm_to_object("Gimbal_Pitch", bm_gp, col, parent=gimbal_yaw, material=mat_accent, location=(0.0, 0.0, -0.055))
    apply_crisp_smooth(gimbal_pitch, 38.0)

    # Glowing optical lens core attached to Gimbal_Pitch
    bm_lens = bmesh.new()
    add_cylinder(bm_lens, (0.0, 0.056, 0.0), 0.017, 0.006, segments=24, rot=(math.pi * 0.5, 0.0, 0.0))
    lens_obj = bm_to_object("LED_GimbalLens", bm_lens, col, parent=gimbal_pitch, material=mat_led)
    apply_crisp_smooth(lens_obj, 38.0)

    os.makedirs(OUT_DIR, exist_ok=True)
    blend_path = os.path.join(OUT_DIR, "drone.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"[build_spatial_assets] Saved {blend_path}")


def build_dioramas_scene():
    reset_scene()
    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = 240
    add_outliner_notes([
        "NOTE_01 // Poly Budget: 5k-25k tris per sector (max 35k) | No UV/Textures needed",
        "NOTE_02 // Prefixes: Plinth_ Terrain_ Water_ Struct_ Landmark_ Util_ Anim_ Callout_",
        "NOTE_03 // Footprint: 36x36m | Datum Z=0 | Apply Scale (1,1,1) | npm run export:spatial",
    ])
    mats = {
        "plinth": get_or_create_mat("Mat_Plinth", (0.12, 0.22, 0.34, 1.0), metallic=0.1, roughness=0.7),
        "terrain": get_or_create_mat("Mat_Terrain", (0.17, 0.42, 0.69, 1.0), metallic=0.05, roughness=0.75),
        "water": get_or_create_mat("Mat_Water", (0.10, 0.29, 0.44, 1.0), metallic=0.1, roughness=0.2),
        "struct": get_or_create_mat("Mat_Structure", (0.22, 0.84, 1.0, 1.0), metallic=0.15, roughness=0.45),
        "landmark": get_or_create_mat("Mat_Utility", (0.51, 0.43, 0.96, 1.0), metallic=0.2, roughness=0.35),
        "callout": get_or_create_mat("Mat_Callout", (1.0, 0.72, 0.30, 0.25), metallic=0.0, roughness=0.8),
    }

    build_sector_fr(mats)
    build_sector_fi(mats)
    build_sector_jp(mats)
    build_sector_be(mats)

    for obj in bpy.data.objects:
        if obj.type == "MESH" and not obj.name.startswith("Callout_"):
            apply_crisp_smooth(obj, 38.0)

    os.makedirs(OUT_DIR, exist_ok=True)
    blend_path = os.path.join(OUT_DIR, "spatial_dioramas.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"[build_spatial_assets] Saved {blend_path}")


if __name__ == "__main__":
    build_dioramas_scene()
    build_drone_scene()
    print("[build_spatial_assets] Done.")
