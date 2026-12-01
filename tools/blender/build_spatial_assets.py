"""
STELLALAB.DEV — Pillar 02 shared mesh helpers and the first-generation drone builder
(assets_src/spatial/drone.blend). The shipped drone comes from drone_v2.blend, and the dioramas
are built by build_spatial_dioramas.py.
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _common import reset_scene, ensure_collection  # noqa: E402

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "assets_src", "spatial")


# ---------------------------------------------------------------------------
# Scene & Mesh Utilities
# ---------------------------------------------------------------------------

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


if __name__ == "__main__":
    build_drone_scene()
    print("[build_spatial_assets] Done.")
