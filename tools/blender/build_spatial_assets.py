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

    # Struct_FR_Blocks: perimeter courtyard blocks with setbacks & rooftop penthouses
    bm_s = bmesh.new()
    courtyard_specs = [
        # (cx, cy, w, d, h, has_setback)
        (-10.5, -7.8, 6.2, 11.5, 5.6, True),
        (11.0, -7.8, 5.8, 11.5, 6.4, True),
        (0.2, -13.4, 15.6, 4.4, 4.8, True),
        (-11.2, 12.6, 7.6, 4.8, 5.2, False),
        (2.0, 13.0, 12.0, 4.2, 4.4, True),
        (12.2, 12.8, 5.6, 4.4, 6.8, True),
    ]
    for cx, cy, w, d, h, setback in courtyard_specs:
        add_box(bm_s, (cx, cy, h * 0.5 + 0.16), (w, d, h), bevel=0.06)
        # Parapet rim
        add_box(bm_s, (cx, cy, h + 0.32), (w + 0.18, d + 0.18, 0.32))
        if setback:
            add_box(bm_s, (cx, cy, h + 1.05), (w * 0.62, d * 0.58, 1.25))
            # Rooftop skylight / HVAC box
            add_box(bm_s, (cx + w * 0.12, cy, h + 1.85), (w * 0.24, d * 0.26, 0.45))
    # Interior courtyard pavilion creating nested occlusion
    add_box(bm_s, (0.8, -6.8, 1.45), (5.2, 3.8, 2.5))
    add_box(bm_s, (0.8, -6.8, 2.85), (6.0, 4.6, 0.28))
    bm_to_object("Struct_FR_Blocks", bm_s, col, parent=root, material=mats["struct"])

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

    # Water_FI_Channel: clean flat datum at Z = 0.0m across channel corridor
    bm_w = bmesh.new()
    add_box(bm_w, (0.0, -1.5, -0.04), (35.4, 8.6, 0.08), rot_z=math.atan(0.55))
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
    bm_to_object("Util_FI_Bridge", bm_b, col, parent=root, material=mats["landmark"])

    # Struct_FI_Campus: stepped Nordic photonics pavilions + skybridge
    bm_s = bmesh.new()
    pavilions = [
        (-8.8, 7.2, 8.6, 5.2, 4.2, 0.15),
        (-11.2, 1.2, 5.6, 4.4, 3.6, 0.15),
        (8.6, -7.6, 9.2, 5.4, 4.6, -0.22),
        (11.4, -1.8, 5.2, 4.6, 3.8, -0.22),
    ]
    for cx, cy, w, d, h, rz in pavilions:
        z0 = max(0.3, fi_terrain_height(cx, cy) - 0.6)
        add_box(bm_s, (cx, cy, z0 + h * 0.5), (w, d, h), rot_z=rz, bevel=0.06)
        # Sloped Nordic monopitch roof cap
        add_pitched_prism(bm_s, cx, cy, z0 + h, w + 0.5, d + 0.5, 1.35, rot_z=rz)
    # Elevated glazed skybridge linking the two NW campus wings
    add_box(bm_s, (-10.0, 4.2, 6.2), (2.2, 4.2, 1.6), rot_z=0.15)
    bm_to_object("Struct_FI_Campus", bm_s, col, parent=root, material=mats["struct"])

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

    # Struct_JP_Towers: high-density stepped towers with podiums & rooftop equipment
    bm_s = bmesh.new()
    towers = [
        (-10.5, 10.2, 6.2, 6.2, 15.2, True),
        (-4.5, 11.4, 4.8, 5.2, 11.4, False),
        (-11.4, -9.8, 6.4, 5.8, 13.8, True),
        (-4.2, -10.8, 5.0, 4.6, 9.6, False),
        (9.8, 10.8, 6.6, 5.6, 14.6, True),
        (11.6, 4.2, 4.6, 4.4, 10.2, False),
    ]
    for cx, cy, w, d, h, hero in towers:
        # Commercial podium (first 3.2m)
        add_box(bm_s, (cx, cy, 1.8), (w + 1.0, d + 1.0, 3.2), bevel=0.06)
        # Main tower shaft
        add_box(bm_s, (cx, cy, h * 0.5 + 0.2), (w, d, h), bevel=0.08)
        # Upper stepped setback tier
        setback_h = 2.4 if hero else 1.5
        add_box(bm_s, (cx, cy, h + setback_h * 0.5 + 0.2), (w * 0.72, d * 0.72, setback_h), bevel=0.06)
        # Rooftop parapet + HVAC + antenna mast
        top_z = h + setback_h + 0.2
        add_box(bm_s, (cx - w * 0.14, cy + d * 0.12, top_z + 0.45), (1.3, 1.1, 0.9))
        if hero:
            # Helipad disk + lightning mast
            add_cylinder(bm_s, (cx + w * 0.1, cy - d * 0.1, top_z + 0.12), 1.35, 0.24, segments=16)
            add_cone(bm_s, (cx - w * 0.2, cy - d * 0.2, top_z + 1.3), 0.12, 0.03, 2.6, segments=8)
    bm_to_object("Struct_JP_Towers", bm_s, col, parent=root, material=mats["struct"])

    # Util_JP_Viaduct: elevated Shinkansen viaduct at Z = 6.0m + aerodynamic bullet train
    bm_v = bmesh.new()
    v_ang = -0.24  # gentle diagonal sweep across central corridor
    v_dir = Vector((math.cos(v_ang), math.sin(v_ang), 0.0))
    v_perp = Vector((-math.sin(v_ang), math.cos(v_ang), 0.0))
    vc = Vector((0.0, -0.4, 6.0))
    v_len = 35.6
    # Dual-track box girder deck
    add_box(bm_v, vc, (v_len, 4.4, 0.95), rot_z=v_ang, bevel=0.05)
    # Left & right acoustic barrier walls
    for s in (-1.0, 1.0):
        add_box(bm_v, vc + v_perp * (s * 2.05) + Vector((0, 0, 0.85)), (v_len, 0.26, 0.95), rot_z=v_ang)
    # 5 T-shaped concrete viaduct piers down to Z = 0
    for t in (-13.0, -6.5, 0.0, 6.5, 13.0):
        p = vc + v_dir * t
        add_box(bm_v, (p.x, p.y, 2.75), (1.1, 1.5, 5.5), rot_z=v_ang, bevel=0.05)
        add_box(bm_v, (p.x, p.y, 5.25), (1.2, 3.8, 0.75), rot_z=v_ang)
    # 3-car aerodynamic Shinkansen train on track
    for car_idx, offset in enumerate((-6.2, 0.0, 6.2)):
        cp = vc + v_dir * offset + v_perp * 0.85 + Vector((0, 0, 1.25))
        add_box(bm_v, cp, (5.6, 1.45, 1.55), rot_z=v_ang, bevel=0.18)
        if car_idx == 2:
            # Tapered bullet nose cone
            nose = cp + v_dir * 3.45 + Vector((0, 0, -0.18))
            add_cone(bm_v, nose, 0.72, 0.14, 1.6, segments=12, rot=(0.0, math.pi * 0.5, v_ang))
    bm_to_object("Util_JP_Viaduct", bm_v, col, parent=root, material=mats["landmark"])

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
    # Octagonal belfry lantern + Gothic spire up to 16.6m
    add_cylinder(bm_l, (bx, by, 13.45), 1.65, 1.7, segments=8)
    add_cone(bm_l, (bx, by, 15.45), 1.55, 0.06, 2.5, segments=8)
    bm_to_object("Landmark_BE_Belfry", bm_l, col, parent=root, material=mats["landmark"])

    # Struct_BE_Gables: perimeter Flemish stepped-gable houses framing the square
    bm_s = bmesh.new()
    # West row (facing east into plaza)
    for idx, y in enumerate((-11.0, -5.2, 0.6, 6.4, 11.8)):
        h = 4.6 + (idx % 3) * 0.85
        rh = 2.6 + (idx % 2) * 0.65
        add_flemish_gable_house(bm_s, -12.6, y, 4.8, 5.6, h, rh, rot_z=math.pi * 0.5)
    # North row (facing south into plaza)
    for idx, x in enumerate((-6.8, -1.6, 3.6)):
        h = 5.0 + (idx % 2) * 0.9
        add_flemish_gable_house(bm_s, x, 13.0, 4.6, 5.4, h, 2.9, rot_z=0.0)
    # South row (facing north into plaza)
    for idx, x in enumerate((-6.4, -1.0, 4.4, 9.8)):
        h = 4.4 + ((idx + 1) % 3) * 0.75
        add_flemish_gable_house(bm_s, x, -13.0, 4.7, 5.4, h, 2.8, rot_z=math.pi)
    bm_to_object("Struct_BE_Gables", bm_s, col, parent=root, material=mats["struct"])

    add_callout_box("Callout_BELFRY_SPIRE", col, root, (bx, by, 8.4), (5.6, 5.6, 16.8), mats["callout"])
    return root


# ---------------------------------------------------------------------------
# Hero Asset: Autonomous LiDAR Mapping Quadcopter (drone.blend)
# Front = +Y in Blender -> -Z Forward in Three.js (+Y Up export)
# ---------------------------------------------------------------------------

def build_drone_scene():
    reset_scene()
    add_outliner_notes([
        "NOTE_01 // Poly Budget: 5k-15k tris (max 25k) | Wingspan ~1.0m | Front = +Y",
        "NOTE_02 // Keep pivots at shafts: Rotor_FL/FR/RL/RR, Gimbal_Yaw, Gimbal_Pitch",
        "NOTE_03 // Apply Scale (1,1,1) | Join static parts to Drone_Body | npm run export:spatial",
    ])
    col = ensure_collection("Drone")

    mat_body = get_or_create_mat("Mat_Drone_Carbon", (0.12, 0.14, 0.18, 1.0), metallic=0.35, roughness=0.4)
    mat_accent = get_or_create_mat("Mat_Drone_Accent", (0.51, 0.43, 0.96, 1.0), metallic=0.25, roughness=0.35)
    mat_rotor = get_or_create_mat("Mat_Drone_Rotor", (0.22, 0.84, 1.0, 1.0), metallic=0.2, roughness=0.3)

    root = create_empty("Drone_Root", col, location=(0.0, 0.0, 0.0))

    # 1. Drone_Body (centered at 0,0,0)
    bm = bmesh.new()
    # Main beveled fuselage core
    add_box(bm, (0.0, 0.0, 0.02), (0.24, 0.36, 0.095), bevel=0.022)
    # Rear battery pack
    add_box(bm, (0.0, -0.14, 0.045), (0.17, 0.16, 0.075), bevel=0.015)
    # Top LiDAR sensor puck + collar
    add_cylinder(bm, (0.0, 0.04, 0.088), 0.068, 0.045, segments=20)
    add_cylinder(bm, (0.0, 0.04, 0.118), 0.056, 0.022, segments=20)
    # 4 carbon diagonal arms + motor bells + lightweight ducted rotor guards
    motor_coords = [
        (-0.34, 0.34),   # FL
        (0.34, 0.34),    # FR
        (-0.34, -0.34),  # RL
        (0.34, -0.34),   # RR
    ]
    for mx, my in motor_coords:
        add_strut(bm, (mx * 0.25, my * 0.25, 0.02), (mx, my, 0.045), thickness=0.028)
        # Motor bell
        add_cylinder(bm, (mx, my, 0.055), 0.036, 0.042, segments=16)
        # Lightweight 12-segment outer rotor guard ring
        guard_r = 0.175
        segs = 14
        ring_pts = [
            (mx + guard_r * math.cos(2 * math.pi * k / segs), my + guard_r * math.sin(2 * math.pi * k / segs), 0.072)
            for k in range(segs)
        ]
        for k in range(segs):
            add_strut(bm, ring_pts[k], ring_pts[(k + 1) % segs], 0.012)
        # 2 guard support spokes
        add_strut(bm, (mx, my, 0.045), ring_pts[0], 0.01)
        add_strut(bm, (mx, my, 0.045), ring_pts[segs // 2], 0.01)
    # Twin T-skid landing gear
    for sx in (-1.0, 1.0):
        add_strut(bm, (sx * 0.09, 0.09, -0.02), (sx * 0.16, 0.10, -0.17), thickness=0.016)
        add_strut(bm, (sx * 0.09, -0.09, -0.02), (sx * 0.16, -0.10, -0.17), thickness=0.016)
        add_strut(bm, (sx * 0.16, -0.22, -0.17), (sx * 0.16, 0.22, -0.17), thickness=0.02)
    bm_to_object("Drone_Body", bm, col, parent=root, material=mat_body)

    # 2. 4 Rotors — each object origin MUST sit at its motor shaft center!
    rotor_specs = [
        ("Rotor_FL", (-0.34, 0.34, 0.082)),
        ("Rotor_FR", (0.34, 0.34, 0.082)),
        ("Rotor_RL", (-0.34, -0.34, 0.082)),
        ("Rotor_RR", (0.34, -0.34, 0.082)),
    ]
    for r_name, r_pos in rotor_specs:
        bm_r = bmesh.new()
        add_cylinder(bm_r, (0.0, 0.0, 0.0), 0.022, 0.018, segments=12)
        # 2 aerodynamic pitched blades
        add_box(bm_r, (0.082, 0.0, 0.002), (0.145, 0.024, 0.006), rot_z=0.08)
        add_box(bm_r, (-0.082, 0.0, 0.002), (0.145, 0.024, 0.006), rot_z=0.08)
        bm_to_object(r_name, bm_r, col, parent=root, material=mat_rotor, location=r_pos)

    # 3. Gimbal_Yaw (origin at vertical yaw axis under nose)
    bm_gy = bmesh.new()
    add_cylinder(bm_gy, (0.0, 0.0, 0.0), 0.026, 0.022, segments=14)
    # U-yoke arms dropping down to pitch hinge at local Z = -0.055
    add_box(bm_gy, (0.0, 0.0, -0.016), (0.095, 0.022, 0.014))
    add_box(bm_gy, (-0.044, 0.0, -0.042), (0.014, 0.022, 0.056))
    add_box(bm_gy, (0.044, 0.0, -0.042), (0.014, 0.022, 0.056))
    gimbal_yaw = bm_to_object("Gimbal_Yaw", bm_gy, col, parent=root, material=mat_accent, location=(0.0, 0.13, -0.038))

    # 4. Gimbal_Pitch (child of Gimbal_Yaw, origin at horizontal pitch axis, facing +Y = Three.js -Z)
    bm_gp = bmesh.new()
    add_box(bm_gp, (0.0, 0.0, 0.0), (0.074, 0.068, 0.058), bevel=0.008)
    # Dual depth-sensor optical lens barrels pointing along +Y
    add_cylinder(bm_gp, (-0.018, 0.042, 0.0), 0.014, 0.024, segments=14, rot=(math.pi * 0.5, 0.0, 0.0))
    add_cylinder(bm_gp, (0.018, 0.042, 0.0), 0.014, 0.024, segments=14, rot=(math.pi * 0.5, 0.0, 0.0))
    bm_to_object("Gimbal_Pitch", bm_gp, col, parent=gimbal_yaw, material=mat_accent, location=(0.0, 0.0, -0.055))

    os.makedirs(OUT_DIR, exist_ok=True)
    blend_path = os.path.join(OUT_DIR, "drone.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"[build_spatial_assets] Saved {blend_path}")


def build_dioramas_scene():
    reset_scene()
    add_outliner_notes([
        "NOTE_01 // Poly Budget: 5k-20k tris per sector (max 35k) | No UV/Textures needed",
        "NOTE_02 // Prefixes: Plinth_ Terrain_ Water_ Struct_ Landmark_ Util_ Callout_",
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

    os.makedirs(OUT_DIR, exist_ok=True)
    blend_path = os.path.join(OUT_DIR, "spatial_dioramas.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"[build_spatial_assets] Saved {blend_path}")


if __name__ == "__main__":
    build_dioramas_scene()
    build_drone_scene()
    print("[build_spatial_assets] Done.")
