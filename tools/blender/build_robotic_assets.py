"""
STELLALAB.DEV — Pillar 03 (Articulated Robotic Arm) Blender 5.x Asset Generator
Builds artist-editable industrial CAD blockout sources with exact ARM_SPEC pivots,
Outliner hierarchy, Shell_/Gear_/Core_/Gripper_ prefixes, and 5 studio PBR materials:
  - assets_src/robotic/robotic_arm.blend  (Part_BaseStatic + Part_J0..J3 + Gripper_L/R)
  - assets_src/robotic/workcell.blend     (Optical Breadboard Table + 3 Calibration Stations)

Run headless via:
  npm run build:robotic
"""

import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "assets_src", "robotic")

# Exact ARM_SPEC vertical pivot heights in Blender (+Z up -> Three.js +Y up)
PIVOTS_Z = {
    "Part_BaseStatic": 0.00,
    "Part_J0_BaseYaw": 0.20,
    "Part_J1_Shoulder": 0.55,
    "Part_J2_Elbow": 1.45,
    "Part_J3_Wrist": 2.20,
}

# Exact Calibration Cube center coordinates in Blender (+Z up, -Y forward -> Three.js +Z)
# Three.js (x, y, z) -> Blender (x, -z, y)
STATIONS = {
    "Station_Reach": (-1.3900, -0.9733, 1.0746),
    "Station_Pick": (-0.7292, 1.2631, 0.1591),
    "Station_Inspect": (0.0000, 1.2537, 1.4805),
}


# ---------------------------------------------------------------------------
# Scene & Material Utilities
# ---------------------------------------------------------------------------

def reset_scene():
    # Open user's startup.blend explicitly with load_ui=True because read_homefile() falls back to factory UI in --background mode
    startup = os.path.join(bpy.utils.user_resource("CONFIG"), "startup.blend")
    if os.path.exists(startup):
        bpy.ops.wm.open_mainfile(filepath=startup, load_ui=True)
    else:
        bpy.ops.wm.read_homefile()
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


def get_or_create_mat(name, rgba, metallic=0.8, roughness=0.35):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
        bsdf = mat.node_tree.nodes.get("Principled BSDF") if mat.node_tree else None
        if bsdf:
            bsdf.inputs["Base Color"].default_value = rgba
            bsdf.inputs["Metallic"].default_value = metallic
            bsdf.inputs["Roughness"].default_value = roughness
        mat.diffuse_color = rgba
    return mat


def add_outliner_notes(notes):
    """Create a top-level '00_NOTES (Not Exported)' collection with viewport-hidden Empty notes."""
    col = ensure_collection("00_NOTES (Not Exported)")
    for idx, text in enumerate(notes, start=1):
        name = f"NOTE_{idx:02d} // {text}"
        empty = bpy.data.objects.new(name, None)
        empty.empty_display_type = "PLAIN_AXES"
        empty.empty_display_size = 0.05
        empty.hide_viewport = True
        empty.hide_render = True
        col.objects.link(empty)
        empty.hide_set(True)
    return col


def create_studio_materials():
    return {
        "shell": get_or_create_mat("Mat_Anodized_Black", (0.110, 0.122, 0.149, 1.0), metallic=0.76, roughness=0.40),
        "gear": get_or_create_mat("Mat_Gear_Steel", (0.220, 0.239, 0.282, 1.0), metallic=0.88, roughness=0.28),
        "chrome": get_or_create_mat("Mat_Bearing_Chrome", (0.824, 0.851, 0.894, 1.0), metallic=0.96, roughness=0.16),
        "copper": get_or_create_mat("Mat_Coil_Copper", (0.784, 0.478, 0.282, 1.0), metallic=0.90, roughness=0.24),
        "rubber": get_or_create_mat("Mat_Rubber_Dark", (0.067, 0.071, 0.082, 1.0), metallic=0.10, roughness=0.75),
    }


def create_empty(name, col, location=(0.0, 0.0, 0.0), parent=None, size=0.18):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = size
    obj.location = location
    col.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def bm_to_object(name, bm, col, parent=None, material=None, location=(0.0, 0.0, 0.0), bevel_width=0.0):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    sharp_rad = math.radians(38.0)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0.0) > sharp_rad)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                loop[uv_layer].uv = (co.x, co.y)
            elif ax >= ay and ax >= az:
                loop[uv_layer].uv = (co.y, co.z)
            else:
                loop[uv_layer].uv = (co.x, co.z)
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
    if bevel_width > 0.0:
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = bevel_width
        mod.segments = 2
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(32.0)
        mod.harden_normals = False
    wn = obj.modifiers.new(name="WeightedNormal", type="WEIGHTED_NORMAL")
    wn.keep_sharp = True
    wn.weight = 60
    return obj


# ---------------------------------------------------------------------------
# Procedural CAD bmesh Primitives
# ---------------------------------------------------------------------------

def add_box(bm, center, size, rot=(0.0, 0.0, 0.0)):
    sx, sy, sz = size
    mat = (
        Matrix.Translation(Vector(center))
        @ Matrix.Rotation(rot[2], 4, "Z")
        @ Matrix.Rotation(rot[1], 4, "Y")
        @ Matrix.Rotation(rot[0], 4, "X")
        @ Matrix.Diagonal((sx, sy, sz, 1.0))
    )
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)


def add_cylinder(bm, center, r1, r2, height, segments=28, rot=(0.0, 0.0, 0.0)):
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


def add_hollow_cylinder(bm, center, r_out_b, r_out_t, r_in_b, r_in_t, height, segments=32, rot=(0.0, 0.0, 0.0)):
    """Closed solid-walled tube so X-plane cutaway reveals real housing wall thickness."""
    rot_m = (
        Matrix.Translation(Vector(center))
        @ Matrix.Rotation(rot[2], 4, "Z")
        @ Matrix.Rotation(rot[1], 4, "Y")
        @ Matrix.Rotation(rot[0], 4, "X")
    )
    hz = height * 0.5
    ob, ot, ib, it = [], [], [], []
    for i in range(segments):
        a = (2.0 * math.pi * i) / segments
        ca, sa = math.cos(a), math.sin(a)
        ob.append(bm.verts.new(rot_m @ Vector((r_out_b * ca, r_out_b * sa, -hz))))
        ot.append(bm.verts.new(rot_m @ Vector((r_out_t * ca, r_out_t * sa, +hz))))
        ib.append(bm.verts.new(rot_m @ Vector((r_in_b * ca, r_in_b * sa, -hz))))
        it.append(bm.verts.new(rot_m @ Vector((r_in_t * ca, r_in_t * sa, +hz))))
    for i in range(segments):
        j = (i + 1) % segments
        bm.faces.new((ob[i], ob[j], ot[j], ot[i]))  # outer wall
        bm.faces.new((ib[j], ib[i], it[i], it[j]))  # inner wall
        bm.faces.new((ot[i], ot[j], it[j], it[i]))  # top rim
        bm.faces.new((ob[j], ob[i], ib[i], ib[j]))  # bottom rim


def add_spur_gear(bm, center, pitch_r, width, teeth=24, tooth_h=0.012, bore_r=0.035, rot=(0.0, 0.0, 0.0)):
    """Toothed spur/harmonic gear wheel with recessed web and central bore."""
    root_r = pitch_r - tooth_h * 0.55
    tip_r = pitch_r + tooth_h * 0.45
    add_hollow_cylinder(bm, center, root_r, root_r, bore_r, bore_r, width, segments=teeth * 2, rot=rot)
    rot_m = (
        Matrix.Translation(Vector(center))
        @ Matrix.Rotation(rot[2], 4, "Z")
        @ Matrix.Rotation(rot[1], 4, "Y")
        @ Matrix.Rotation(rot[0], 4, "X")
    )
    tooth_arc = (2.0 * math.pi * pitch_r / teeth) * 0.44
    for i in range(teeth):
        a = (2.0 * math.pi * i) / teeth
        local_m = (
            rot_m
            @ Matrix.Rotation(a, 4, "Z")
            @ Matrix.Translation(Vector((root_r + tooth_h * 0.42, 0.0, 0.0)))
            @ Matrix.Diagonal((tooth_h * 0.95, tooth_arc, width * 0.92, 1.0))
        )
        bmesh.ops.create_cube(bm, size=1.0, matrix=local_m)


def add_ball_bearing(bm, center, r_outer, r_inner, width, balls=14, rot=(0.0, 0.0, 0.0)):
    """Machined ball-bearing assembly: outer race, inner race, and chrome balls."""
    race_t = (r_outer - r_inner) * 0.26
    add_hollow_cylinder(bm, center, r_outer, r_outer, r_outer - race_t, r_outer - race_t, width, 28, rot)
    add_hollow_cylinder(bm, center, r_inner + race_t, r_inner + race_t, r_inner, r_inner, width, 28, rot)
    rot_m = (
        Matrix.Translation(Vector(center))
        @ Matrix.Rotation(rot[2], 4, "Z")
        @ Matrix.Rotation(rot[1], 4, "Y")
        @ Matrix.Rotation(rot[0], 4, "X")
    )
    ball_r = min((r_outer - r_inner) * 0.24, width * 0.36)
    mid_r = (r_outer + r_inner) * 0.5
    for i in range(balls):
        a = (2.0 * math.pi * i) / balls
        pos = rot_m @ Vector((mid_r * math.cos(a), mid_r * math.sin(a), 0.0))
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=ball_r, matrix=Matrix.Translation(pos))


# ---------------------------------------------------------------------------
# Robotic Arm Assembly (assets_src/robotic/robotic_arm.blend)
# ---------------------------------------------------------------------------

def build_robotic_arm():
    reset_scene()
    mats = create_studio_materials()

    add_outliner_notes([
        "POLY BUDGET: Ideal 25k-50k tris, Max 80k tris (Draco GLB < 700 KB geo / <= 5 MB w/ textures)",
        "TEX BUDGET: 1024px ideal, 2048px MAX (hero Shell_*); 512px small Gear/Core; <= 2 material sets",
        "BAKE & PACK: Principled BSDF (BaseColor sRGB; Rough/Metal/Normal/AO Non-Color); NO direct light; Pack Resources before Ctrl+S",
        "PIVOTS (DO NOT MOVE): Base Z=0.00 | J0 Z=0.20 | J1 Z=0.55 | J2 Z=1.45 | J3 Z=2.20 | Tip Z=2.42m",
        "PREFIXES: Shell_* (Cutaway) | Gear_* (Auto-spin) | Core_* (Chrome/Coil/Cable) | Gripper_L & Gripper_R",
        "GRIPPER CLEARANCE: Closed gap ~0.070m | Max open ~0.130m (matches 0.070m target blocks on workcell)",
        "SCALE & DATUM: Metric 1.0, Z-up -> +Y-up on export, Apply Scale (Ctrl+A = 1,1,1) before export",
        "EXPORT CMD: npm run export:robotic (auto-validates contracts & exports Draco GLB)",
    ])

    # --- 01_BaseStatic (0.00m -> 0.20m) ---
    col_base = ensure_collection("01_BaseStatic")
    p_base = create_empty("Part_BaseStatic", col_base, (0.0, 0.0, PIVOTS_Z["Part_BaseStatic"]))

    bm = bmesh.new()
    # Multi-tier bolted base flange + 8 scalloped mounting lugs + 8 gusset ribs
    add_hollow_cylinder(bm, (0, 0, 0.018), 0.295, 0.282, 0.165, 0.165, 0.036, 48)
    add_hollow_cylinder(bm, (0, 0, 0.052), 0.255, 0.238, 0.168, 0.168, 0.034, 48)
    add_hollow_cylinder(bm, (0, 0, 0.130), 0.228, 0.198, 0.175, 0.165, 0.125, 48)
    for i in range(8):
        a = i * math.pi / 4.0
        ca, sa = math.cos(a), math.sin(a)
        add_box(bm, (0.215 * ca, 0.215 * sa, 0.105), (0.044, 0.024, 0.115), (0, 0, a))
        a_lug = a + math.pi / 8.0
        add_cylinder(bm, (0.275 * math.cos(a_lug), 0.275 * math.sin(a_lug), 0.018), 0.030, 0.028, 0.036, 20)
    # Rear power/telemetry junction box
    add_box(bm, (-0.235, 0.0, 0.085), (0.11, 0.16, 0.12))
    bm_to_object("Shell_Base_Housing", bm, col_base, p_base, mats["shell"], bevel_width=0.0025)

    bm = bmesh.new()
    add_ball_bearing(bm, (0, 0, 0.178), 0.178, 0.116, 0.036, balls=18)
    add_cylinder(bm, (0, 0, 0.092), 0.092, 0.092, 0.164, 32)
    bm_to_object("Core_Base_Bearing", bm, col_base, p_base, mats["chrome"])

    bm = bmesh.new()
    for i in range(8):
        a = i * math.pi / 4.0 + math.pi / 8.0
        add_cylinder(bm, (0.275 * math.cos(a), 0.275 * math.sin(a), 0.042), 0.013, 0.013, 0.016, 8)
    for zc in (0.065, 0.110):
        add_cylinder(bm, (-0.295, -0.042, zc), 0.012, 0.012, 0.022, 16, (0, math.pi / 2, 0))
        add_cylinder(bm, (-0.295, +0.042, zc), 0.012, 0.012, 0.022, 16, (0, math.pi / 2, 0))
    bm_to_object("Shell_Base_Bolts", bm, col_base, p_base, mats["shell"])

    # --- 02_J0_BaseYaw (0.20m -> 0.55m, local span 0.00 -> 0.35m) ---
    col_j0 = ensure_collection("02_J0_BaseYaw")
    p_j0 = create_empty("Part_J0_BaseYaw", col_j0, (0.0, 0.0, PIVOTS_Z["Part_J0_BaseYaw"]))

    bm = bmesh.new()
    add_hollow_cylinder(bm, (0, 0, 0.088), 0.198, 0.178, 0.155, 0.145, 0.168, 48)
    # Twin sculpted shoulder clevis cheeks + bearing boss rings around J1
    add_box(bm, (0.0, -0.138, 0.255), (0.205, 0.040, 0.225))
    add_box(bm, (0.0, +0.138, 0.255), (0.205, 0.040, 0.225))
    add_hollow_cylinder(bm, (0.0, -0.138, 0.350), 0.132, 0.132, 0.088, 0.088, 0.046, 36, (math.pi / 2, 0, 0))
    add_hollow_cylinder(bm, (0.0, +0.138, 0.350), 0.132, 0.132, 0.088, 0.088, 0.046, 36, (math.pi / 2, 0, 0))
    # Rear servo drive housing with cooling ribs
    add_box(bm, (-0.155, 0.0, 0.185), (0.14, 0.20, 0.18))
    for rz in (0.13, 0.17, 0.21, 0.25):
        add_box(bm, (-0.228, 0.0, rz), (0.016, 0.17, 0.014))
    bm_to_object("Shell_J0_Turntable", bm, col_j0, p_j0, mats["shell"], bevel_width=0.0025)

    bm = bmesh.new()
    add_spur_gear(bm, (0, 0, 0.045), 0.145, 0.036, teeth=30, tooth_h=0.011, bore_r=0.045)
    add_spur_gear(bm, (0, 0, 0.115), 0.105, 0.028, teeth=22, tooth_h=0.010, bore_r=0.040)
    bm_to_object("Gear_J0_Drive", bm, col_j0, p_j0, mats["gear"])

    bm = bmesh.new()
    add_spur_gear(bm, (0, 0, 0), 0.044, 0.024, teeth=18, tooth_h=0.007, bore_r=0.016, rot=(0, math.pi / 2, 0))
    bm_to_object("Gear_J0_Pinion", bm, col_j0, p_j0, mats["gear"], location=(-0.135, 0.0, 0.185))

    bm = bmesh.new()
    add_cylinder(bm, (0, 0, 0.145), 0.042, 0.042, 0.26, 28)
    add_hollow_cylinder(bm, (-0.135, 0.0, 0.185), 0.056, 0.056, 0.024, 0.024, 0.13, 28, (0, math.pi / 2, 0))
    bm_to_object("Core_J0_MotorBox", bm, col_j0, p_j0, mats["copper"])

    # --- 03_J1_Shoulder (0.55m -> 1.45m, local span 0.00 -> 0.90m) ---
    col_j1 = ensure_collection("03_J1_Shoulder")
    p_j1 = create_empty("Part_J1_Shoulder", col_j1, (0.0, 0.0, PIVOTS_Z["Part_J1_Shoulder"]))

    bm = bmesh.new()
    # Shoulder drum + stepped end bezels
    add_hollow_cylinder(bm, (0, 0, 0.0), 0.148, 0.148, 0.122, 0.122, 0.22, 44, (math.pi / 2, 0, 0))
    add_hollow_cylinder(bm, (0, 0, 0.45), 0.112, 0.094, 0.092, 0.076, 0.74, 36)
    # Tapered aerospace frame side rails + front/rear flange ribs
    add_box(bm, (0.0, -0.098, 0.45), (0.082, 0.024, 0.68))
    add_box(bm, (0.0, +0.098, 0.45), (0.082, 0.024, 0.68))
    add_box(bm, (-0.078, 0.0, 0.45), (0.028, 0.145, 0.62))
    add_box(bm, (+0.078, 0.0, 0.45), (0.028, 0.145, 0.62))
    # Cross brace collars along upper arm
    for zc in (0.28, 0.56):
        add_hollow_cylinder(bm, (0, 0, zc), 0.116, 0.116, 0.094, 0.094, 0.036, 36)
    bm_to_object("Shell_J1_OuterArm", bm, col_j1, p_j1, mats["shell"], bevel_width=0.0025)

    bm = bmesh.new()
    add_spur_gear(bm, (0, 0.0, 0.0), 0.114, 0.046, teeth=32, tooth_h=0.011, bore_r=0.036, rot=(math.pi / 2, 0, 0))
    add_spur_gear(bm, (0, -0.056, 0.0), 0.088, 0.028, teeth=24, tooth_h=0.009, bore_r=0.036, rot=(math.pi / 2, 0, 0))
    bm_to_object("Gear_J1_Harmonic", bm, col_j1, p_j1, mats["gear"])

    # Separate centered idler gear near elbow transition so it spins on its own axle
    bm = bmesh.new()
    add_spur_gear(bm, (0, 0, 0), 0.070, 0.032, teeth=22, tooth_h=0.009, bore_r=0.024, rot=(math.pi / 2, 0, 0))
    bm_to_object("Gear_J1_Idler", bm, col_j1, p_j1, mats["gear"], location=(0.0, 0.0, 0.74))

    bm = bmesh.new()
    add_ball_bearing(bm, (0, +0.068, 0.0), 0.108, 0.058, 0.026, balls=16, rot=(math.pi / 2, 0, 0))
    add_ball_bearing(bm, (0, -0.068, 0.0), 0.108, 0.058, 0.026, balls=16, rot=(math.pi / 2, 0, 0))
    add_cylinder(bm, (0, 0, 0.0), 0.034, 0.034, 0.25, 28, (math.pi / 2, 0, 0))
    add_cylinder(bm, (0, 0, 0.46), 0.028, 0.024, 0.78, 28)
    for zc in (0.18, 0.36, 0.54, 0.72):
        add_cylinder(bm, (0, 0, zc), 0.044, 0.044, 0.022, 24)
    bm_to_object("Core_J1_Bearings", bm, col_j1, p_j1, mats["chrome"])

    bm = bmesh.new()
    for zc in (0.24, 0.45, 0.66):
        add_hollow_cylinder(bm, (0, 0, zc), 0.066, 0.066, 0.038, 0.038, 0.085, 32)
    bm_to_object("Core_J1_StatorCoils", bm, col_j1, p_j1, mats["copper"])

    bm = bmesh.new()
    add_cylinder(bm, (-0.055, 0.0, 0.46), 0.012, 0.012, 0.76, 16)
    add_cylinder(bm, (+0.055, 0.0, 0.46), 0.012, 0.012, 0.76, 16)
    bm_to_object("Core_J1_Cables", bm, col_j1, p_j1, mats["rubber"])

    # --- 04_J2_Elbow (1.45m -> 2.20m, local span 0.00 -> 0.75m) ---
    col_j2 = ensure_collection("04_J2_Elbow")
    p_j2 = create_empty("Part_J2_Elbow", col_j2, (0.0, 0.0, PIVOTS_Z["Part_J2_Elbow"]))

    bm = bmesh.new()
    add_hollow_cylinder(bm, (0, 0, 0.0), 0.122, 0.122, 0.098, 0.098, 0.185, 44, (math.pi / 2, 0, 0))
    # Rear elbow counterbalance housing
    add_box(bm, (-0.095, 0.0, 0.02), (0.12, 0.145, 0.145))
    # Cylindrical rotary forearm + machined rectangular wrist-fork shroud
    add_hollow_cylinder(bm, (0, 0, 0.28), 0.090, 0.078, 0.072, 0.062, 0.42, 36)
    add_box(bm, (0.0, -0.072, 0.54), (0.085, 0.022, 0.36))
    add_box(bm, (0.0, +0.072, 0.54), (0.085, 0.022, 0.36))
    add_hollow_cylinder(bm, (0, 0, 0.44), 0.092, 0.092, 0.070, 0.070, 0.042, 36)
    bm_to_object("Shell_J2_Forearm", bm, col_j2, p_j2, mats["shell"], bevel_width=0.002)

    bm = bmesh.new()
    add_spur_gear(bm, (0, 0.0, 0.0), 0.092, 0.042, teeth=28, tooth_h=0.010, bore_r=0.030, rot=(math.pi / 2, 0, 0))
    bm_to_object("Gear_J2_Harmonic", bm, col_j2, p_j2, mats["gear"])

    bm = bmesh.new()
    add_spur_gear(bm, (0, 0, 0), 0.064, 0.028, teeth=22, tooth_h=0.008, bore_r=0.022)
    bm_to_object("Gear_J2_WristDrive", bm, col_j2, p_j2, mats["gear"], location=(0.0, 0.0, 0.145))

    bm = bmesh.new()
    add_ball_bearing(bm, (0, +0.054, 0.0), 0.088, 0.046, 0.022, balls=14, rot=(math.pi / 2, 0, 0))
    add_ball_bearing(bm, (0, -0.054, 0.0), 0.088, 0.046, 0.022, balls=14, rot=(math.pi / 2, 0, 0))
    add_cylinder(bm, (0, 0, 0.0), 0.028, 0.028, 0.205, 28, (math.pi / 2, 0, 0))
    add_cylinder(bm, (0, 0, 0.38), 0.022, 0.018, 0.64, 28)
    for zc in (0.28, 0.56):
        add_cylinder(bm, (0, 0, zc), 0.034, 0.034, 0.020, 24)
    bm_to_object("Core_J2_DriveShaft", bm, col_j2, p_j2, mats["chrome"])

    bm = bmesh.new()
    for zc in (0.24, 0.46):
        add_hollow_cylinder(bm, (0, 0, zc), 0.052, 0.052, 0.028, 0.028, 0.075, 28)
    bm_to_object("Core_J2_StatorCoils", bm, col_j2, p_j2, mats["copper"])

    # --- 05_J3_Wrist (2.20m -> 2.42m tip, local span 0.00 -> 0.22m) ---
    col_j3 = ensure_collection("05_J3_Wrist")
    p_j3 = create_empty("Part_J3_Wrist", col_j3, (0.0, 0.0, PIVOTS_Z["Part_J3_Wrist"]))

    bm = bmesh.new()
    add_hollow_cylinder(bm, (0, 0, 0.0), 0.084, 0.084, 0.066, 0.066, 0.135, 36, (math.pi / 2, 0, 0))
    add_hollow_cylinder(bm, (0, 0, 0.075), 0.068, 0.058, 0.052, 0.044, 0.088, 32)
    bm_to_object("Shell_J3_WristBody", bm, col_j3, p_j3, mats["shell"], bevel_width=0.0015)

    bm = bmesh.new()
    add_spur_gear(bm, (0, 0.0, 0.0), 0.062, 0.032, teeth=22, tooth_h=0.008, bore_r=0.022, rot=(math.pi / 2, 0, 0))
    bm_to_object("Gear_J3_WristGear", bm, col_j3, p_j3, mats["gear"])

    bm = bmesh.new()
    add_cylinder(bm, (0, 0, 0.0), 0.020, 0.020, 0.145, 24, (math.pi / 2, 0, 0))
    # Horizontal gripper rail along Blender +/-Y (Three.js +/-Z) so jaws never clip pedestal collars
    add_cylinder(bm, (0.0, 0.0, 0.118), 0.056, 0.052, 0.024, 32)
    add_box(bm, (0.0, 0.0, 0.132), (0.052, 0.128, 0.026))
    add_cylinder(bm, (0.0, 0.0, 0.148), 0.013, 0.013, 0.115, 20, (math.pi / 2, 0, 0))
    bm_to_object("Core_J3_GripperMount", bm, col_j3, p_j3, mats["chrome"], bevel_width=0.0015)

    # Tapered articulated parallel gripper jaws along +/-Y (Three.js +/-Z) — tips at local z = 0.22m
    bm = bmesh.new()
    add_box(bm, (0.0, 0.0, 0.022), (0.032, 0.018, 0.044))
    add_box(bm, (0.0, 0.004, 0.054), (0.024, 0.013, 0.032), (-0.18, 0, 0))
    add_box(bm, (0.0, 0.009, 0.072), (0.020, 0.010, 0.016))
    bm_to_object("Gripper_L", bm, col_j3, p_j3, mats["chrome"], location=(0.0, -0.044, 0.140), bevel_width=0.0012)

    bm = bmesh.new()
    add_box(bm, (0.0, 0.0, 0.022), (0.032, 0.018, 0.044))
    add_box(bm, (0.0, -0.004, 0.054), (0.024, 0.013, 0.032), (0.18, 0, 0))
    add_box(bm, (0.0, -0.009, 0.072), (0.020, 0.010, 0.016))
    bm_to_object("Gripper_R", bm, col_j3, p_j3, mats["chrome"], location=(0.0, +0.044, 0.140), bevel_width=0.0012)

    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, "robotic_arm.blend")
    bpy.ops.wm.save_as_mainfile(filepath=out_path)
    print(f"[build_robotic_assets] Saved {os.path.relpath(out_path, REPO_ROOT)}")


# ---------------------------------------------------------------------------
# Optical Breadboard Workcell (assets_src/robotic/workcell.blend)
# ---------------------------------------------------------------------------

def build_workcell():
    reset_scene()
    mats = create_studio_materials()

    add_outliner_notes([
        "POLY BUDGET: Ideal 5k-15k tris, Max 25k tris (Draco GLB < 150 KB geo / <= 3 MB w/ textures)",
        "TEX BUDGET: 1024px ideal, 2048px MAX (Table_Optical_Breadboard); 512px Station_*; WebP export",
        "BAKE & PACK: Principled BSDF (BaseColor sRGB; Rough/Metal/Normal/AO Non-Color); Pack Resources before Ctrl+S",
        "DATUM: Workcell_Root at (0,0,0), Tabletop top surface at exact Z = 0.00m",
        "REQUIRED NODES: Workcell_Root | Table_Optical_Breadboard | Table_Breadboard_Holes | Table_Breadboard_Ruler",
        "STATIONS (P_FK): Reach (-1.39,-0.9733,1.0746) | Pick (-0.7292,1.2631,0.1591) | Inspect (0,1.2537,1.4805)",
        "TARGET SIZE: Center at Station_* (0,0,0); grip width 0.065-0.075m (max 0.12m); height 0.06-0.09m",
        "PEDESTAL DATUM: Stepped chuck below local Z=-0.035m; base flange flush on tabletop Z=0.00m",
        "EXPORT CMD: npm run export:robotic (auto-validates contracts & exports Draco GLB)",
    ])

    col_wc = ensure_collection("00_Workcell")
    root = create_empty("Workcell_Root", col_wc, (0.0, 0.0, 0.0), size=0.3)

    # Optical Breadboard Table (top surface at exact Z = 0.00m, square 3.60 x 3.60m)
    bm = bmesh.new()
    add_box(bm, (0.0, 0.0, -0.07), (3.6, 3.6, 0.14))
    # Perimeter frame rail
    add_box(bm, (0.0, -1.82, -0.07), (3.68, 0.04, 0.15))
    add_box(bm, (0.0, +1.82, -0.07), (3.68, 0.04, 0.15))
    add_box(bm, (-1.82, 0.0, -0.07), (0.04, 3.60, 0.15))
    add_box(bm, (+1.82, 0.0, -0.07), (0.04, 3.60, 0.15))
    # 4 isolation legs
    for lx in (-1.55, 1.55):
        for ly in (-1.55, 1.55):
            add_cylinder(bm, (lx, ly, -0.44), 0.09, 0.10, 0.60, 20)
    bm_to_object("Table_Optical_Breadboard", bm, col_wc, root, mats["shell"], bevel_width=0.004)

    # M6 threaded hole matrix placeholder (artist-editable single source of truth)
    bm = bmesh.new()
    station_xy = [(sx, sy) for (sx, sy, _) in STATIONS.values()]
    x = -1.65
    while x <= 1.66:
        y = -1.65
        while y <= 1.66:
            under_station = any(math.hypot(x - sx, y - sy) < 0.21 for sx, sy in station_xy)
            if math.hypot(x, y) > 0.46 and not under_station:
                add_cylinder(bm, (x, y, 0.0001), 0.012, 0.012, 0.0002, segments=8)
            y += 0.15
        x += 0.15
    bm_to_object("Table_Breadboard_Holes", bm, col_wc, root, mats["rubber"])

    # Perimeter millimeter ruler tick marks placeholder
    bm = bmesh.new()
    t = -1.7
    while t <= 1.701:
        major = abs(round(t * 10) % 5) == 0
        length = 0.06 if major else 0.03
        width = 0.006 if major else 0.003
        add_box(bm, (t, +1.76 - length * 0.5, 0.0004), (width, length, 0.0008))
        add_box(bm, (t, -1.76 + length * 0.5, 0.0004), (width, length, 0.0008))
        add_box(bm, (+1.76 - length * 0.5, t, 0.0004), (length, width, 0.0008))
        add_box(bm, (-1.76 + length * 0.5, t, 0.0004), (length, width, 0.0008))
        t += 0.1
    bm_to_object("Table_Breadboard_Ruler", bm, col_wc, root, mats["chrome"])

    # 3 Distinct Optical-Metrology Payloads + Stepped Chuck Pedestals at exact P_FK coordinates
    #   Pick    -> 0.070m Fiducial Calibration Gauge Cube
    #   Reach   -> 0.072m Optical Lens Ring Mount + Retaining Bezel
    #   Inspect -> 0.068m Metrology Sensor Module w/ Aperture & Cooling Fins
    for name, (sx, sy, sz) in STATIONS.items():
        st_empty = create_empty(name, col_wc, (sx, sy, sz), parent=root, size=0.12)
        half = 0.035

        if name == "Station_Pick":
            cube_s = 0.070
            bm_tgt = bmesh.new()
            add_box(bm_tgt, (0.0, 0.0, 0.0), (cube_s, cube_s, cube_s))
            tgt_obj = bm_to_object(f"Core_{name}_Target", bm_tgt, col_wc, st_empty, mats["chrome"], bevel_width=0.003)

            bm_ret = bmesh.new()
            t_bar, l_bar, d_bar = 0.0022, 0.050, 0.0014
            add_box(bm_ret, (0.0, 0.0, half + 0.0003), (l_bar, t_bar, d_bar))
            add_box(bm_ret, (0.0, 0.0, half + 0.0003), (t_bar, l_bar, d_bar))
            add_hollow_cylinder(bm_ret, (0.0, 0.0, half + 0.0003), 0.020, 0.020, 0.0175, 0.0175, d_bar, 20)
            for sign in (-1.0, 1.0):
                add_box(bm_ret, (sign * (half + 0.0003), 0.0, 0.0), (d_bar, l_bar, t_bar))
                add_box(bm_ret, (sign * (half + 0.0003), 0.0, 0.0), (d_bar, t_bar, l_bar))
                add_box(bm_ret, (0.0, sign * (half + 0.0003), 0.0), (l_bar, d_bar, t_bar))
                add_box(bm_ret, (0.0, sign * (half + 0.0003), 0.0), (t_bar, d_bar, l_bar))
            bm_to_object(f"Core_{name}_Reticle", bm_ret, col_wc, tgt_obj, mats["gear"])

        elif name == "Station_Reach":
            # Optical Lens Ring Mount (outer Ø 0.072m, gripper-ready side flats at X = ±0.035m)
            bm_tgt = bmesh.new()
            add_hollow_cylinder(bm_tgt, (0.0, 0.0, 0.0), 0.036, 0.036, 0.027, 0.027, 0.052, 24, (math.pi / 2, 0, 0))
            add_box(bm_tgt, (0.0, 0.0, -0.029), (0.068, 0.044, 0.012))
            tgt_obj = bm_to_object(f"Core_{name}_Target", bm_tgt, col_wc, st_empty, mats["shell"], bevel_width=0.002)

            bm_opt = bmesh.new()
            # Retaining brass/copper ring + central optical lens element
            add_hollow_cylinder(bm_opt, (0.0, -0.020, 0.0), 0.029, 0.029, 0.023, 0.023, 0.010, 24, (math.pi / 2, 0, 0))
            add_cylinder(bm_opt, (0.0, 0.0, 0.0), 0.025, 0.025, 0.016, 24, (math.pi / 2, 0, 0))
            bm_to_object(f"Core_{name}_Optics", bm_opt, col_wc, tgt_obj, mats["copper"])

        else:
            # Precision Laser / Metrology Sensor Block (0.068m wide, cooling fins + aperture bezel)
            bm_tgt = bmesh.new()
            add_box(bm_tgt, (0.0, 0.0, 0.0), (0.068, 0.060, 0.056))
            for fz in (-0.014, 0.0, 0.014):
                add_box(bm_tgt, (0.0, 0.008, fz), (0.072, 0.032, 0.004))
            tgt_obj = bm_to_object(f"Core_{name}_Target", bm_tgt, col_wc, st_empty, mats["gear"], bevel_width=0.002)

            bm_sen = bmesh.new()
            # Front optical aperture bezel + top alignment pin + rear connector collar
            add_hollow_cylinder(bm_sen, (0.0, -0.032, 0.002), 0.018, 0.018, 0.012, 0.012, 0.010, 20, (math.pi / 2, 0, 0))
            add_cylinder(bm_sen, (0.0, -0.029, 0.002), 0.011, 0.011, 0.006, 16, (math.pi / 2, 0, 0))
            add_cylinder(bm_sen, (0.0, 0.033, 0.0), 0.010, 0.010, 0.012, 12, (math.pi / 2, 0, 0))
            add_cylinder(bm_sen, (0.0, 0.0, 0.031), 0.006, 0.006, 0.008, 12)
            bm_to_object(f"Core_{name}_Sensor", bm_sen, col_wc, tgt_obj, mats["chrome"])

        # Stepped circular chuck collar + column + bolted base flange down to Z = 0.00m
        collar_h = 0.018
        flange_h = 0.024
        post_h = max(0.02, sz - half - collar_h - flange_h)
        bm_ped = bmesh.new()
        add_cylinder(bm_ped, (0.0, 0.0, -half - collar_h * 0.5), 0.056, 0.052, collar_h, 24)
        add_cylinder(bm_ped, (0.0, 0.0, -half - collar_h - post_h * 0.5), 0.023, 0.027, post_h, 20)
        add_cylinder(bm_ped, (0.0, 0.0, -sz + flange_h * 0.5), 0.076, 0.070, flange_h, 24)
        for bi in range(4):
            ba = bi * math.pi / 2.0 + math.pi / 4.0
            add_cylinder(bm_ped, (0.056 * math.cos(ba), 0.056 * math.sin(ba), -sz + flange_h + 0.004), 0.007, 0.007, 0.008, 6)
        bm_to_object(f"Core_{name}_Pedestal", bm_ped, col_wc, st_empty, mats["chrome"], bevel_width=0.002)

    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, "workcell.blend")
    bpy.ops.wm.save_as_mainfile(filepath=out_path)
    print(f"[build_robotic_assets] Saved {os.path.relpath(out_path, REPO_ROOT)}")


if __name__ == "__main__":
    build_robotic_arm()
    build_workcell()
    print("[build_robotic_assets] All Pillar 03 .blend sources generated cleanly.")
