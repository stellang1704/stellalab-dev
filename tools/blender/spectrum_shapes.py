"""
Procedural shapes for the Spectrum still life. Pure bmesh: every function returns a new bmesh in metres,
Z up, resting on Z = 0 unless stated. Normals are smooth except across edges sharper than `sharpen`'s angle.
"""

import math
import random

import bmesh
import numpy as np
from mathutils import Vector, noise


def sharpen(bm, degrees=40.0):
    """Mark edges between faces that meet at a sharp angle so smooth shading keeps hard corners."""
    limit = math.radians(degrees)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            e.smooth = e.link_faces[0].normal.angle(e.link_faces[1].normal) < limit
    return bm


def project_uv(bm, mode, scale=1.0):
    """UVs in metres: 'planar' (XY), 'box' (by dominant face axis) or 'cyl' (angle 0..1 around Z, height in metres)."""
    layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        axis = max(range(3), key=lambda i: abs(f.normal[i]))
        coords = []
        for loop in f.loops:
            c = loop.vert.co
            if mode == "planar":
                uv = [c.x, c.y]
            elif mode == "box":
                uv = [[c.y, c.z], [c.x, c.z], [c.x, c.y]][axis]
            else:
                uv = [math.atan2(c.y, c.x) / math.tau % 1.0, c.z]
            coords.append([uv[0] * (1.0 if mode == "cyl" else scale), uv[1] * scale])
        if mode == "cyl" and max(c[0] for c in coords) - min(c[0] for c in coords) > 0.5:  # a face across the seam
            for c in coords:
                c[0] += 1.0 if c[0] < 0.5 else 0.0
        for loop, c in zip(f.loops, coords):
            loop[layer].uv = c
    return bm


def box(size, bevel=0.0, segments=4):
    """Axis-aligned box centred on the origin, optionally with rounded edges (4 segments by default)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.verts[:] + bm.edges[:], offset=bevel, segments=segments, affect="EDGES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def fruit(radius, scale=(1, 1, 1), seed=0.0, dimple=0.012, points=0.0):
    """Orange or lemon: an ellipsoid with a peel texture of fine dimples, a stem dimple on top and optional lemon tips along X."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=80, v_segments=40, radius=1.0)
    for v in bm.verts:
        n = v.co.normalized()
        r = 1.0 + dimple * noise.noise(n * 14.0 + Vector((seed, seed, seed))) + 0.4 * dimple * noise.noise(n * 40.0 + Vector((seed, 0, 0)))
        r -= 0.07 * max(0.0, (n.z - 0.9) / 0.1) ** 2  # stem dimple
        r += points * max(0.0, (abs(n.x) - 0.85) / 0.15) ** 2  # lemon tips
        v.co = Vector((n.x * scale[0], n.y * scale[1], n.z * scale[2])) * radius * r
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def citrus_half(radius, seed=0.0, segments=10):
    """A halved citrus with the cut face on Z = 0. Returns (rind, flesh): the dome (Z >= 0) and the cut face with its segments.

    The flesh faces point to -Z (out of the dome); flip the pair by pi about X to lay it cut side up.
    """
    rind = bmesh.new()
    bmesh.ops.create_uvsphere(rind, u_segments=72, v_segments=36, radius=1.0)
    for v in rind.verts:
        n = v.co.normalized()
        v.co = n * radius * (1.0 + 0.012 * noise.noise(n * 14.0 + Vector((seed, seed, seed))) + 0.005 * noise.noise(n * 40.0))
    bmesh.ops.bisect_plane(rind, geom=rind.verts[:] + rind.edges[:] + rind.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, 1), clear_inner=True)
    bmesh.ops.recalc_face_normals(rind, faces=rind.faces)

    flesh = bmesh.new()
    rings, steps = 7, 8
    core, inner, pith = 0.1 * radius, 0.88 * radius, 0.93 * radius
    gap = math.radians(1.6)
    for k in range(segments):
        a0 = k * math.tau / segments + gap
        a1 = (k + 1) * math.tau / segments - gap
        grid = []
        for i in range(rings):
            r = core + (inner - core) * i / (rings - 1)
            row = []
            for j in range(steps):
                a = a0 + (a1 - a0) * j / (steps - 1)
                edge = min(i, rings - 1 - i, j, steps - 1 - j)
                z = -0.0014 * radius / 0.034 * min(1.0, edge / 2.0)  # juicy bulge out of the cut plane
                row.append(flesh.verts.new((r * math.cos(a), r * math.sin(a), z)))
            grid.append(row)
        for i in range(rings - 1):
            for j in range(steps - 1):
                flesh.faces.new((grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]))
    ring = []  # pith: the white ring between the segments and the rind, and the centre core
    for r0, r1 in ((inner, pith), (pith, radius * 0.995)):
        ring.append(bmesh.ops.create_circle(flesh, cap_ends=False, segments=48, radius=r1)["verts"])
        ring.append(bmesh.ops.create_circle(flesh, cap_ends=False, segments=48, radius=r0)["verts"])
    for outer, inner_ring in ((ring[1], ring[0]), (ring[3], ring[2])):
        for i in range(48):
            flesh.faces.new((inner_ring[i], inner_ring[(i + 1) % 48], outer[(i + 1) % 48], outer[i]))
    bmesh.ops.create_circle(flesh, cap_ends=True, segments=16, radius=core)
    backing = bmesh.ops.create_circle(flesh, cap_ends=True, segments=48, radius=radius * 0.99)["verts"]  # closes the gaps between segments
    for v in backing:
        v.co.z = 0.0006 * radius / 0.034
    bmesh.ops.recalc_face_normals(flesh, faces=flesh.faces)
    for f in flesh.faces:  # make every face look to -Z
        if f.normal.z > 0:
            f.normal_flip()
    return rind, flesh


def citrus_slice(radius, thickness=0.004, seed=0.0, segments=10):
    """A thin round citrus slice lying on Z = 0: a rind band and a segmented face on each side. Returns (rind, flesh)."""
    import bpy  # only to merge two bmeshes through a temporary mesh

    _, face = citrus_half(radius, seed, segments)
    flesh = face.copy()  # bottom face, normals -Z
    top = face.copy()
    for f in top.faces:
        f.normal_flip()
    for v in top.verts:
        v.co.z = thickness - v.co.z
    tmp = bpy.data.meshes.new("slice_tmp")
    top.to_mesh(tmp)
    flesh.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)
    face.free()
    top.free()
    rind = bmesh.new()
    bmesh.ops.create_cone(rind, cap_ends=False, segments=64, radius1=radius, radius2=radius, depth=thickness)
    for v in rind.verts:
        v.co.z += thickness / 2
        v.co.x *= 1.0 + 0.01 * noise.noise(Vector((v.co.x * 90, v.co.y * 90, seed)))
    bmesh.ops.recalc_face_normals(rind, faces=rind.faces)
    return rind, flesh


def wedge(radius, angle_deg=55.0, seed=0.0):
    """A citrus wedge (a lune of the sphere): peel outside, two flat cut faces. Returns (peel, flesh), axis along Z."""
    peel, flesh = bmesh.new(), bmesh.new()
    a_max = math.radians(angle_deg)
    nu, nv = 14, 24

    def point(u, v, r=radius):
        return Vector((r * math.sin(v) * math.cos(u), r * math.sin(v) * math.sin(u), r * math.cos(v)))

    grid = [[peel.verts.new(point(a_max * i / nu, math.pi * j / nv) * (1.0 + 0.012 * noise.noise(point(i, j, 1.0) * 0.5 + Vector((seed, 0, 0))))) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            peel.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    for u, flip in ((0.0, True), (a_max, False)):
        axis = flesh.verts.new((0, 0, 0))
        arc = [flesh.verts.new(point(u, math.pi * j / nv)) for j in range(nv + 1)]
        for j in range(nv):
            flesh.faces.new((axis, arc[j + 1], arc[j]) if flip else (axis, arc[j], arc[j + 1]))
    for bm in (peel, flesh):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return peel, flesh


def _smooth(e0, e1, v):
    t = min(max((v - e0) / (e1 - e0), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def cloth(width, depth, seed, hem=0.014):
    """A single square of cotton with a sewn hem: the cloth is 1.3 mm thick and the hem band along all four edges is twice as thick
    (the turned-over border), with a soft step where the stitching runs. Low, wide wrinkles, slightly lifted corners and a gentle
    puff. Lowest point on Z = 0, footprint width x depth centred on the origin."""
    nx, ny = int(width / 0.0045) + 1, int(depth / 0.0045) + 1
    bm = bmesh.new()
    top, bottom = [], []
    for j in range(ny):
        trow, brow = [], []
        for i in range(nx):
            x, y = -width / 2 + width * i / (nx - 1), -depth / 2 + depth * j / (ny - 1)
            edge = min(x + width / 2, width / 2 - x, y + depth / 2, depth / 2 - y)
            band = 1.0 - _smooth(hem - 0.0015, hem + 0.0015, edge)
            lift = 0.004 * (abs(2 * x / width) ** 6 + abs(2 * y / depth) ** 6)
            puff = 0.005 * max(0.0, 1.0 - (2 * x / width) ** 2) * max(0.0, 1.0 - (2 * y / depth) ** 2)
            wrinkle = 0.0042 * noise.noise(Vector((x * 7, y * 7, seed))) + 0.0022 * noise.noise(Vector((x * 16, y * 16, seed + 4))) + 0.001 * noise.noise(Vector((x * 34, y * 34, seed + 8)))
            z = lift + puff + wrinkle
            trow.append(bm.verts.new((x, y, z + 0.0013 * band)))
            brow.append(bm.verts.new((x, y, z - 0.0013)))
        top.append(trow)
        bottom.append(brow)
    for j in range(ny - 1):
        for i in range(nx - 1):
            bm.faces.new((top[j][i], top[j][i + 1], top[j + 1][i + 1], top[j + 1][i]))
            bm.faces.new((bottom[j][i], bottom[j + 1][i], bottom[j + 1][i + 1], bottom[j][i + 1]))
    for i in range(nx - 1):
        bm.faces.new((top[0][i], bottom[0][i], bottom[0][i + 1], top[0][i + 1]))
        bm.faces.new((top[-1][i], top[-1][i + 1], bottom[-1][i + 1], bottom[-1][i]))
    for j in range(ny - 1):
        bm.faces.new((top[j][0], top[j + 1][0], bottom[j + 1][0], bottom[j][0]))
        bm.faces.new((top[j][-1], bottom[j][-1], bottom[j + 1][-1], top[j + 1][-1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    low = min(v.co.z for v in bm.verts)
    for v in bm.verts:
        v.co.z -= low
    return bm
