"""
CC0 photogrammetry props (Poly Haven) for the Spectrum still life: import a glTF, keep one part, and give it the project
material. The models bring their own UVs and structure; the hue is dropped later in spectrum_textures.attach_model, so the
spectral model still decides the colour of every material.
"""

import os

import bpy
from mathutils import Matrix

MODEL_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets_src", "spectrum", "models")


def import_model(model_id, name, material, parent, part=None, location=(0, 0, 0), rotation=(0, 0, 0), scale=1.0, collection="01_STILL_LIFE"):
    """Import models/<id>/<id>.gltf, keep the mesh named <id>_<part> (or the only one), rest it on Z = 0 at the given XY and return it."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODEL_DIR, model_id, f"{model_id}.gltf"))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    keep = next((o for o in meshes if part and o.name.endswith(f"_{part}")), meshes[0])
    for o in new:
        if o is not keep:
            bpy.data.objects.remove(o, do_unlink=True)
    keep.data.transform(keep.matrix_world)  # bake the import transform into the mesh
    keep.parent, keep.matrix_world = None, Matrix.Identity(4)
    keep.name = name
    keep["scan"] = True
    if scale != 1.0:
        keep.data.transform(Matrix.Scale(scale, 4))
    if isinstance(material, dict):  # one material per slot, matched on the slot name suffix (glass, cork, wine, label ...)
        slots = [slot.material.name if slot.material else "" for slot in keep.material_slots]
        keep.data.materials.clear()
        for slot_name in slots:
            keep.data.materials.append(next(m for key, m in material.items() if key in slot_name))
    else:
        keep.data.materials.clear()
        keep.data.materials.append(material)
    for col in list(keep.users_collection):
        col.objects.unlink(keep)
    bpy.context.scene.collection.children[collection].objects.link(keep)
    keep.parent = parent
    keep.rotation_mode = "XYZ"  # glTF imports use quaternions, which would ignore the Euler angles
    keep.rotation_euler = rotation
    bpy.context.view_layer.update()
    low = min((keep.matrix_world @ v.co).z for v in keep.data.vertices)
    keep.location = (location[0], location[1], -low)
    return keep
