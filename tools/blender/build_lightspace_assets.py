"""
STELLALAB.DEV — Pillar 01 (Lightspace Duplex Penthouse) Blender 5.x Asset Generator
Builds artist-editable base files with canonical collections, naming contracts,
dual UV channels (UVMap + LightmapUV), and low-poly colliders:
  - assets_src/lightspace/penthouse.blend
  - assets_src/lightspace/city_env.blend

Run headless via:
  npm run build:lightspace
"""

import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "assets_src", "lightspace")


# ---------------------------------------------------------------------------
# Scene & Material Utilities
# ---------------------------------------------------------------------------

def reset_scene():
    # Open user's startup.blend explicitly with load_ui=True because read_homefile() falls back to factory UI in --background mode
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


def get_or_create_mat(name, rgba, metallic=0.0, roughness=0.7, alpha=1.0, emission=None):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
        bsdf = mat.node_tree.nodes.get("Principled BSDF") if mat.node_tree else None
        if bsdf:
            bsdf.inputs["Base Color"].default_value = rgba
            bsdf.inputs["Metallic"].default_value = metallic
            bsdf.inputs["Roughness"].default_value = roughness
            bsdf.inputs["Alpha"].default_value = alpha
            if emission is not None:
                bsdf.inputs["Emission Color"].default_value = emission
                bsdf.inputs["Emission Strength"].default_value = 3.0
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


def create_empty(name, col, location=(0.0, 0.0, 0.0), parent=None, size=0.35):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = size
    obj.location = location
    col.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def add_box(bm, center_threejs, size_threejs):
    """Add an axis-aligned box specified in Three.js (+Y up, +Z forward) converted to Blender (+Z up, -Y forward)."""
    tx, ty, tz = center_threejs
    sx, sy, sz = size_threejs
    mat = Matrix.Translation(Vector((tx, -tz, ty))) @ Matrix.Diagonal((sx, sz, sy, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)


def add_sloped_ramp(bm, x_center, x_width, y_start, y_end, z_start, z_end):
    """Add a single sloped quad in Three.js coordinates for smooth stair collision."""
    hw = x_width * 0.5
    # Convert Three.js (x, y, z) -> Blender (x, -z, y)
    v0 = bm.verts.new((x_center - hw, -z_start, y_start))
    v1 = bm.verts.new((x_center + hw, -z_start, y_start))
    v2 = bm.verts.new((x_center + hw, -z_end, y_end))
    v3 = bm.verts.new((x_center - hw, -z_end, y_end))
    bm.faces.new((v0, v1, v2, v3))


def init_uv_layers(mesh, include_lightmap_uv=True):
    """Ensure UVMap (uv0) and optional LightmapUV (uv1) exist with simple box projection."""
    uv0 = mesh.uv_layers.new(name="UVMap")
    mesh.uv_layers.active = uv0
    if include_lightmap_uv:
        mesh.uv_layers.new(name="LightmapUV")

    # Populate simple planar/box UVs so exported .glb always carries valid uv & uv1 attributes
    verts = mesh.vertices
    for uv_layer in mesh.uv_layers:
        for poly in mesh.polygons:
            n = poly.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for li in poly.loop_indices:
                co = verts[mesh.loops[li].vertex_index].co
                if az >= ax and az >= ay:
                    u, v = co.x * 0.1 + 0.5, co.y * 0.1 + 0.5
                elif ax >= ay:
                    u, v = co.y * 0.1 + 0.5, co.z * 0.1 + 0.5
                else:
                    u, v = co.x * 0.1 + 0.5, co.z * 0.1 + 0.5
                uv_layer.data[li].uv = (u, v)


def bm_to_object(name, bm, col, parent=None, material=None, include_uv0=True, include_uv1=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    if include_uv0:
        init_uv_layers(mesh, include_lightmap_uv=include_uv1)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (0.0, 0.0, 0.0)
    col.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    if material is not None:
        obj.data.materials.append(material)
    return obj


# ---------------------------------------------------------------------------
# Penthouse Base Scene Builder
# ---------------------------------------------------------------------------

def build_penthouse_blend():
    reset_scene()

    add_outliner_notes([
        "BUDGET: 350k-650k tris | Colliders: 100-300 tris",
        "PIVOT: All objects at (0,0,0) & scale (1,1,1)",
        "UV0: UVMap (PBR) | UV1: LightmapUV (0% overlap)",
        "UV1 MARGIN: 0.006-0.008 (12-16px at 2048px)",
        "LM 2048: struct1, struct2+Ceiling, living, kitchen",
        "LM 1024: bed1, circ | NoLM: Glass, Metals, Emissive",
        "BAKE: 32f Diffuse (Direct+Indirect ON, Color OFF)",
        "SKY: Nishita SunDisc OFF | 75/40/12 deg | Night 0",
        "SAVE: PNG 16bit RGB SaveAsRender OFF (no attach)",
        "PATH: public/models/lightspace/lightmaps/<z>_<k>.png",
        "PBR: Keep Image Tex; bake Procedural nodes to UV0",
        "EXPORT: npm run export:lightspace -> penthouse.glb",
    ])

    col_struct = ensure_collection("01_LM_Structure")
    col_zones = ensure_collection("02_LM_Zones")
    col_nolm = ensure_collection("03_NoLM_Materials")
    col_colliders = ensure_collection("04_Colliders")

    mats = {
        "stone": get_or_create_mat("Mat_Stone_Floor", (0.25, 0.23, 0.21, 1.0), roughness=0.60),
        "plaster": get_or_create_mat("Mat_Plaster_Wall", (0.82, 0.79, 0.73, 1.0), roughness=0.85),
        "travertine": get_or_create_mat("Mat_Travertine", (0.70, 0.60, 0.45, 1.0), roughness=0.70),
        "wood": get_or_create_mat("Mat_Walnut_Wood", (0.07, 0.035, 0.02, 1.0), roughness=0.52),
        "fabric": get_or_create_mat("Mat_Sofa_Fabric", (0.15, 0.16, 0.19, 1.0), roughness=0.90),
        "glass": get_or_create_mat("NoLM_Glass", (0.80, 0.90, 0.95, 1.0), metallic=0.0, roughness=0.06, alpha=0.25),
        "metal": get_or_create_mat("NoLM_Metals", (0.75, 0.77, 0.80, 1.0), metallic=0.95, roughness=0.20),
        "emissive": get_or_create_mat("NoLM_Emissive", (1.0, 0.82, 0.58, 1.0), emission=(1.0, 0.78, 0.48, 1.0)),
        "collider": get_or_create_mat("Mat_Collider_Proxy", (0.10, 0.65, 0.85, 1.0), roughness=0.90, alpha=0.35),
    }

    root = create_empty("Penthouse_Root", col_struct, location=(0.0, 0.0, 0.0), size=0.5)

    # 1. Structure Zone 1 (2048^2): Level 1 floor + double-height walls
    bm = bmesh.new()
    add_box(bm, (0.0, -0.1, 0.0), (14.0, 0.2, 10.0))      # Level 1 Floor
    add_box(bm, (0.0, 3.0, -5.0), (14.0, 6.0, 0.2))       # Wall N
    add_box(bm, (-7.0, 3.0, 0.0), (0.2, 6.0, 10.0))       # Wall W (double-height travertine)
    add_box(bm, (7.0, 3.0, 0.0), (0.2, 6.0, 10.0))        # Wall E
    bm_to_object("LM_struct1_Main", bm, col_struct, parent=root, material=mats["plaster"])

    # 2. Structure Zone 2 (2048^2): Mezzanine / Level 2 shell + Balcony architectural shell
    bm = bmesh.new()
    add_box(bm, (3.5, 3.0, 0.0), (7.0, 0.25, 10.0))       # Mezzanine slab
    add_box(bm, (0.0, -0.1, 6.25), (14.0, 0.2, 2.5))      # Balcony slab
    bm_to_object("LM_struct2_Main", bm, col_struct, parent=root, material=mats["stone"])

    # 3. Ceiling (separate object for Dollhouse cutaway; shares UV1 zone with LM_struct2_Main)
    bm = bmesh.new()
    add_box(bm, (0.0, 6.1, 0.0), (14.0, 0.2, 10.0))
    bm_to_object("Ceiling", bm, col_struct, parent=root, material=mats["plaster"])

    # 4. Living Zone (2048^2)
    bm = bmesh.new()
    add_box(bm, (-3.5, 0.4, -1.8), (3.0, 0.8, 1.1))       # Sofa placeholder
    bm_to_object("LM_living_Main", bm, col_zones, parent=root, material=mats["fabric"])

    # 5. Kitchen & Dining Zone (2048^2)
    bm = bmesh.new()
    add_box(bm, (3.2, 0.475, -2.0), (2.6, 0.95, 1.1))     # Kitchen island
    add_box(bm, (2.0, 0.375, 1.2), (2.2, 0.75, 1.0))      # Dining table
    bm_to_object("LM_kitchen_Main", bm, col_zones, parent=root, material=mats["wood"])

    # 6. Master Bedroom 1 Zone (1024^2 / 2048^2)
    bm = bmesh.new()
    add_box(bm, (4.0, 3.45, -2.0), (2.2, 0.65, 2.4))      # Bed placeholder on Mezzanine
    bm_to_object("LM_bed1_Main", bm, col_zones, parent=root, material=mats["fabric"])

    # 7. Circulation & Balcony Zone (1024^2)
    bm = bmesh.new()
    for i in range(10):
        add_box(bm, (-6.3, 0.15 + i * 0.3, 3.8 - i * 0.32), (1.1, 0.3, 0.32))
    bm_to_object("LM_circ_Main", bm, col_zones, parent=root, material=mats["travertine"])

    # 8. Non-lightmapped Materials (UVMap only, no LightmapUV)
    bm = bmesh.new()
    add_box(bm, (0.0, 0.55, 7.45), (14.0, 1.1, 0.04))     # Balcony glass railing placeholder
    bm_to_object("NoLM_Glass", bm, col_nolm, parent=root, material=mats["glass"], include_uv1=False)

    bm = bmesh.new()
    add_box(bm, (0.0, 1.12, 7.45), (14.0, 0.05, 0.06))    # Balcony metal handrail placeholder
    bm_to_object("NoLM_Metals", bm, col_nolm, parent=root, material=mats["metal"], include_uv1=False)

    bm = bmesh.new()
    add_box(bm, (3.2, 2.85, -2.0), (2.2, 0.04, 0.08))     # Cove / pendant emissive placeholder
    bm_to_object("NoLM_Emissive", bm, col_nolm, parent=root, material=mats["emissive"], include_uv1=False)

    # 9. Low-Poly Invisible Colliders (100-300 tris total)
    bm = bmesh.new()
    add_box(bm, (0.0, -0.01, 0.0), (13.6, 0.02, 9.6))     # Level 1 walkable floor
    add_box(bm, (0.0, -0.01, 6.25), (13.6, 0.02, 2.3))    # Balcony walkable floor
    add_box(bm, (3.5, 3.12, 0.0), (6.6, 0.02, 9.6))       # Level 2 walkable floor
    add_sloped_ramp(bm, -6.3, 1.1, 0.0, 3.0, 4.0, 0.6)    # Smooth stair ramp
    c_floor = bm_to_object("Collider_Floor", bm, col_colliders, parent=root, material=mats["collider"], include_uv0=False, include_uv1=False)
    c_floor.hide_render = True

    bm = bmesh.new()
    add_box(bm, (0.0, 1.5, -4.9), (14.0, 3.0, 0.1))       # North wall blocker
    add_box(bm, (-6.9, 1.5, 0.0), (0.1, 3.0, 10.0))       # West wall blocker
    add_box(bm, (6.9, 1.5, 0.0), (0.1, 3.0, 10.0))        # East wall blocker
    add_box(bm, (0.0, 0.6, 7.45), (14.0, 1.2, 0.1))       # Balcony edge blocker
    c_walls = bm_to_object("Collider_Walls", bm, col_colliders, parent=root, material=mats["collider"], include_uv0=False, include_uv1=False)
    c_walls.hide_render = True

    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, "penthouse.blend")
    bpy.ops.wm.save_as_mainfile(filepath=out_path)
    print(f"[build_lightspace_assets] Saved {os.path.relpath(out_path, REPO_ROOT)}")


def build_city_env_blend():
    reset_scene()

    add_outliner_notes([
        "BUDGET: <=40k tris | No LightmapUV (dynamic sun)",
        "DATUM: Penthouse Z=0 | Host roof -0.2m | Road -48m",
        "PIVOT: CityEnv_Root & children at (0,0,0) scale 1",
        "EXPORT: npm run export:lightspace -> city_env.glb",
    ])

    col_tower = ensure_collection("01_Host_Tower")
    col_street = ensure_collection("02_Street_Grid")
    col_skyline = ensure_collection("03_City_Skyline")

    mats = {
        "host_concrete": get_or_create_mat("Mat_Host_Concrete", (0.18, 0.19, 0.22, 1.0), roughness=0.78),
        "rooftop_deck": get_or_create_mat("Mat_Rooftop_Deck", (0.24, 0.23, 0.21, 1.0), roughness=0.72),
        "asphalt": get_or_create_mat("Mat_Street_Asphalt", (0.06, 0.065, 0.075, 1.0), roughness=0.92),
        "road_marking": get_or_create_mat("Mat_Road_Marking", (0.22, 0.23, 0.25, 1.0), roughness=0.85),
        "midrise": get_or_create_mat("Mat_City_Midrise", (0.20, 0.22, 0.26, 1.0), roughness=0.82),
        "highrise": get_or_create_mat("Mat_City_Highrise", (0.14, 0.17, 0.22, 1.0), metallic=0.15, roughness=0.45),
    }

    root = create_empty("CityEnv_Root", col_tower, location=(0.0, 0.0, 0.0), size=1.0)
    street_y = -48.0

    # 1. Host Tower underneath the penthouse (Three.js Y = -0.2 down to -48.0)
    bm = bmesh.new()
    add_box(bm, (0.0, -24.1, 0.5), (17.0, 47.8, 15.0))  # Main tower shaft
    bm_to_object("Host_Tower_Body", bm, col_tower, parent=root, material=mats["host_concrete"], include_uv1=False)

    bm = bmesh.new()
    add_box(bm, (0.0, -0.35, 0.5), (18.2, 0.35, 16.2))  # Rooftop cornice / terrace ledge
    bm_to_object("Host_Rooftop_Deck", bm, col_tower, parent=root, material=mats["rooftop_deck"], include_uv1=False)

    # 2. Street Level Ground & Road Grid (Z = -48m)
    bm = bmesh.new()
    add_box(bm, (0.0, street_y - 0.5, 0.0), (260.0, 1.0, 260.0))
    bm_to_object("City_Ground_Plane", bm, col_street, parent=root, material=mats["asphalt"], include_uv1=False)

    bm = bmesh.new()
    for offset in (-64.0, -32.0, 0.0, 32.0, 64.0):
        add_box(bm, (offset, street_y + 0.04, 0.0), (7.5, 0.08, 240.0))  # N-S avenues
        add_box(bm, (0.0, street_y + 0.04, offset), (240.0, 0.08, 7.5))  # E-W streets
    bm_to_object("City_Roads", bm, col_street, parent=root, material=mats["road_marking"], include_uv1=False)

    # 3. Surrounding City Blocks (seated firmly at street_y = -48m)
    bm_mid = bmesh.new()
    bm_high = bmesh.new()
    grid_coords = (-80.0, -48.0, -16.0, 16.0, 48.0, 80.0)
    for gx in grid_coords:
        for gz in grid_coords:
            # Leave the central host-tower block clear
            if abs(gx) <= 18.0 and abs(gz) <= 18.0:
                continue
            seed = abs(math.sin(gx * 12.9898 + gz * 78.233) * 43758.5453) % 1.0
            dist = math.hypot(gx, gz)
            is_highrise = (seed > 0.52) and (dist > 34.0)
            w = 14.0 + (seed * 8.0)
            d = 14.0 + (((seed * 7.3) % 1.0) * 8.0)
            if is_highrise:
                h = 38.0 + ((seed * 3.7) % 1.0) * 34.0
                add_box(bm_high, (gx, street_y + h * 0.5, gz), (w, h, d))
                # Upper setback crown
                add_box(bm_high, (gx, street_y + h + 3.0, gz), (w * 0.68, 6.0, d * 0.68))
            else:
                h = 12.0 + ((seed * 5.1) % 1.0) * 20.0
                add_box(bm_mid, (gx, street_y + h * 0.5, gz), (w, h, d))

    bm_to_object("City_Midrise_Blocks", bm_mid, col_skyline, parent=root, material=mats["midrise"], include_uv1=False)
    bm_to_object("City_Highrise_Towers", bm_high, col_skyline, parent=root, material=mats["highrise"], include_uv1=False)

    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, "city_env.blend")
    bpy.ops.wm.save_as_mainfile(filepath=out_path)
    print(f"[build_lightspace_assets] Saved {os.path.relpath(out_path, REPO_ROOT)}")


if __name__ == "__main__":
    build_penthouse_blend()
    build_city_env_blend()
