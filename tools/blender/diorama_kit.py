"""
Shared kit for the Pillar 02 dioramas: primitives, keep-out layout, vehicle animation and the
checks that every sector must pass (no vehicle intersects anything, no detail floats).

Units are metres in the shipped model, Z up, plinth +-36.6. Keep every detail at least about 0.4 m
across: the virtual depth sensor cannot resolve less at 320x240.
"""

import math

import bmesh
import bpy
import mathutils.geometry
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

EDGE = 35.6       # terrain half size
CLIP = 35.7       # the web viewer clips moving objects outside this square
FRAMES = 480      # one loop, 19.2 s at 25 fps
BUDGET = 35000    # triangles per sector


# ---------------------------------------------------------------------------
# Primitives
# ---------------------------------------------------------------------------

def add_box(bm, center, size, rot_z=0.0, bevel=0.0):
    """Appends an axis-aligned or Z-rotated box."""
    matrix = (Matrix.Translation(Vector(center)) @ Matrix.Rotation(rot_z, 4, "Z")
              @ Matrix.Diagonal((*size, 1.0)))
    verts = bmesh.ops.create_cube(bm, size=1.0, matrix=matrix)["verts"]
    if bevel > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)


def add_cone(bm, center, r1, r2, height, segments=16, rot=(0.0, 0.0, 0.0)):
    matrix = (Matrix.Translation(Vector(center)) @ Matrix.Rotation(rot[2], 4, "Z")
              @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X"))
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segments, radius1=r1,
                          radius2=r2, depth=height, matrix=matrix)


def add_cylinder(bm, center, radius, height, segments=16, rot=(0.0, 0.0, 0.0)):
    add_cone(bm, center, radius, radius, height, segments, rot)


def add_strut(bm, p1, p2, thickness=0.4):
    """A square-section member between two points."""
    a, b = Vector(p1), Vector(p2)
    span = b - a
    if span.length < 1e-5:
        return
    turn = Vector((0.0, 0.0, 1.0)).rotation_difference(span.normalized())
    matrix = (Matrix.Translation((a + b) * 0.5) @ turn.to_matrix().to_4x4()
              @ Matrix.Diagonal((thickness, thickness, span.length, 1.0)))
    bmesh.ops.create_cube(bm, size=1.0, matrix=matrix)


def add_pitched_prism(bm, cx, cy, z_base, width_x, depth_y, ridge_h, rot_z=0.0):
    """A gable roof whose ridge runs along Y before `rot_z`."""
    hw, hd = width_x * 0.5, depth_y * 0.5
    matrix = Matrix.Translation(Vector((cx, cy, z_base))) @ Matrix.Rotation(rot_z, 4, "Z")
    verts = [bm.verts.new(matrix @ Vector(p)) for p in
             ((-hw, -hd, 0), (hw, -hd, 0), (hw, hd, 0), (-hw, hd, 0), (0, -hd, ridge_h), (0, hd, ridge_h))]
    for face in ((0, 3, 2, 1), (0, 1, 4), (2, 3, 5), (1, 2, 5, 4), (3, 0, 4, 5)):
        bm.faces.new([verts[i] for i in face])


def solid(bm, bottom, top):
    """A prism between two equal-length rings of points."""
    low = [bm.verts.new(p) for p in bottom]
    high = [bm.verts.new(p) for p in top]
    n = len(low)
    bm.faces.new(list(reversed(low)))
    bm.faces.new(high)
    for i in range(n):
        bm.faces.new((low[i], low[(i + 1) % n], high[(i + 1) % n], high[i]))


def slab(bm, outline, z0, z1):
    solid(bm, [(x, y, z0) for x, y in outline], [(x, y, z1) for x, y in outline])


def stamp(target, build, x, y, angle=0.0, z=0.0):
    """Builds geometry in local coordinates and adds it to `target` at the given pose."""
    local = bmesh.new()
    build(local)
    bmesh.ops.recalc_face_normals(local, faces=local.faces)
    local.transform(Matrix.Translation((x, y, z)) @ Matrix.Rotation(angle, 4, "Z"))
    mesh = bpy.data.meshes.new("stamp")
    local.to_mesh(mesh)
    local.free()
    target.from_mesh(mesh)
    bpy.data.meshes.remove(mesh)


def gable_roof(bm, w, d, z, h, ridge_along_x=False, x=0.0, y=0.0):
    if ridge_along_x:
        add_pitched_prism(bm, x, y, z, d, w, h, rot_z=math.pi / 2)
    else:
        add_pitched_prism(bm, x, y, z, w, d, h)


def pointed_window(bm, x, y, z, w, h, along_x=True):
    """A tall window with a pointed head on a wall whose face runs along X (or along Y)."""
    add_box(bm, (x, y, z + h / 2), (w, 0.3, h) if along_x else (0.3, w, h))
    head = [(-w / 2, 0.0), (w / 2, 0.0), (0.0, w * 0.75)]
    if along_x:
        solid(bm, [(x + u, y - 0.15, z + h + v) for u, v in head], [(x + u, y + 0.15, z + h + v) for u, v in head])
    else:
        solid(bm, [(x - 0.15, y + u, z + h + v) for u, v in head], [(x + 0.15, y + u, z + h + v) for u, v in head])


def turret(bm, x, y, z0, h, r, spire, sides=8):
    add_cylinder(bm, (x, y, z0 + h / 2), r, h, segments=sides)
    add_cylinder(bm, (x, y, z0 + h), r * 1.3, 0.4, segments=sides)
    add_cone(bm, (x, y, z0 + h + 0.2 + spire / 2), r * 1.05, 0.05, spire, segments=sides)


def add_plinth(bm):
    """The shared 73 m base under street level: skirt, collar, corner brackets and rim ticks."""
    add_box(bm, (0, 0, -1.352), (72.0, 72.0, 2.257), bevel=0.36)
    add_box(bm, (0, 0, -0.112), (72.8, 72.8, 0.223), bevel=0.1)
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_box(bm, (sx * 35.7, sy * 35.7, -1.24), (1.6, 1.6, 2.505))
    for t in (-24.0, -12.0, 0.0, 12.0, 24.0):
        for s in (-1, 1):
            add_box(bm, (t, s * 36.44, -0.682), (0.44, 0.32, 1.116))
            add_box(bm, (s * 36.44, t, -0.682), (0.32, 0.44, 1.116))


def resolve_coplanar(bm, step=0.05, tolerance=0.012, passes=3):
    """
    Pulls apart faces of different loose parts that face the same way in (almost) the same plane and
    overlap, such as a fin whose top is flush with the roof it stands on. The smaller part has the verts
    on that plane moved `step` metres into its own body, so the larger part's face is the only one there.
    The millimetre offsets of `separate_skins` are too fine to hold against depth-buffer precision.
    Returns the number of overlapping pairs found in the first pass.
    """
    found_first = None
    for _ in range(passes):
        bm.normal_update()
        bm.verts.index_update()
        island_of, islands = {}, []
        for start in bm.verts:
            if start.index in island_of:
                continue
            island_of[start.index] = len(islands)
            stack, group = [start], []
            while stack:
                v = stack.pop()
                group.append(v)
                for e in v.link_edges:
                    o = e.other_vert(v)
                    if o.index not in island_of:
                        island_of[o.index] = len(islands)
                        stack.append(o)
            islands.append(group)

        def volume(group):
            lo = [min(v.co[i] for v in group) for i in range(3)]
            hi = [max(v.co[i] for v in group) for i in range(3)]
            return (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2])
        volumes = [volume(g) for g in islands]

        groups = {}
        for loops in bm.calc_loop_triangles():
            face = loops[0].face
            n = face.normal
            if n.z < -0.5:  # undersides are never seen
                continue
            co = [l.vert.co.copy() for l in loops]
            d = n.dot(co[0])
            key = (round(n.x * 200), round(n.y * 200), round(n.z * 200), round(d / 0.03))
            lo = [min(c[i] for c in co) - tolerance for i in range(3)]
            hi = [max(c[i] for c in co) + tolerance for i in range(3)]
            groups.setdefault(key, []).append((co, n, d, island_of[loops[0].vert.index], lo, hi))

        def inside(tri, p):
            r = mathutils.geometry.intersect_point_tri(p, *tri)
            return r is not None and (p - r).length < tolerance

        def probes(co):
            c = (co[0] + co[1] + co[2]) / 3
            return [c] + [v.lerp(c, 0.25) for v in co]

        shifts = {}  # island -> {(rounded normal, rounded d): (normal, d)}
        pairs = 0
        for tris in groups.values():
            if len(tris) < 2:
                continue
            for i in range(len(tris)):
                for j in range(i + 1, len(tris)):
                    a, b = tris[i], tris[j]
                    if a[3] == b[3] or a[1].dot(b[1]) < 0.999 or abs(a[1].dot(b[0][0]) - a[2]) > tolerance:
                        continue
                    if any(a[4][k] > b[5][k] or b[4][k] > a[5][k] for k in range(3)):
                        continue
                    if not (any(inside(a[0], p) for p in probes(b[0])) or any(inside(b[0], p) for p in probes(a[0]))):
                        continue
                    pairs += 1
                    for mover in sorted((a[3], b[3]), key=lambda k: volumes[k]):
                        n = a[1]
                        along = [v.co.dot(n) for v in islands[mover]]
                        if max(along) - min(along) > 0.13:  # thick enough to give 5 cm
                            shifts.setdefault(mover, {})[(round(n.x * 200), round(n.y * 200), round(n.z * 200), round(a[2] / 0.03))] = (n.copy(), a[2])
                            break
        if found_first is None:
            found_first = pairs
        if not shifts:
            break
        moves = []
        for island, planes in shifts.items():
            for n, d in planes.values():
                moves.extend((v, -n * step) for v in islands[island] if abs(v.co.dot(n) - d) < 0.004)
        for v, move in moves:
            v.co += move
    return found_first


def separate_skins(bm):
    """
    Pushes each loose part out by its own 0-30 mm. Parts overlap freely while modelling, and wherever
    two of them share a plane the renderer cannot decide which one is in front (z-fighting).
    """
    bm.normal_update()
    seen, parts = set(), []
    for start in bm.verts:
        if start in seen:
            continue
        seen.add(start)
        stack, group = [start], []
        while stack:
            v = stack.pop()
            group.append(v)
            for e in v.link_edges:
                o = e.other_vert(v)
                if o not in seen:
                    seen.add(o)
                    stack.append(o)
        parts.append(group)
    moves = [(v, v.normal * (v.calc_shell_factor() * 0.003 * (i * 7 % 11))) for i, group in enumerate(parts) for v in group]
    for v, move in moves:
        v.co += move


# ---------------------------------------------------------------------------
# Curves, footprints and keep-out layout
# ---------------------------------------------------------------------------

def catmull(points, closed, steps=24):
    pts = [Vector((x, y, 0.0)) for x, y in points]
    n = len(pts)
    out = []
    for i in range(n if closed else n - 1):
        p0, p1, p2, p3 = (pts[(i + k - 1) % n] if closed else pts[min(max(i + k - 1, 0), n - 1)] for k in range(4))
        for s in range(steps):
            t = s / steps
            out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    if not closed:
        out.append(pts[-1])
    return out


class Path:
    """A horizontal polyline addressed by distance travelled."""

    def __init__(self, points, closed=False):
        self.points = points + [points[0]] if closed else points
        self.closed = closed
        self.at_length = [0.0]
        for a, b in zip(self.points, self.points[1:]):
            self.at_length.append(self.at_length[-1] + (b - a).length)
        self.length = self.at_length[-1]
        # Plain tuples: layout tests measure distances to a path millions of times.
        self.segments = [(a.x, a.y, b.x - a.x, b.y - a.y, (b.x - a.x) ** 2 + (b.y - a.y) ** 2, start)
                         for a, b, start in zip(self.points, self.points[1:], self.at_length)]

    def at(self, s):
        s = s % self.length if self.closed else min(max(s, 0.0), self.length)
        lo, hi = 0, len(self.at_length) - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            lo, hi = (mid, hi) if self.at_length[mid] <= s else (lo, mid)
        a, b = self.points[lo], self.points[hi]
        span = self.at_length[hi] - self.at_length[lo]
        return a.lerp(b, 0.0 if span == 0 else (s - self.at_length[lo]) / span)

    def tangent(self, s):
        return (self.at(s + 0.4) - self.at(s - 0.4)).normalized()

    def normal(self, s):
        """Unit vector to the left of the direction of travel."""
        t = self.tangent(s)
        return Vector((-t.y, t.x, 0.0))

    def offset(self, distance, step=1.0):
        """A parallel path, `distance` to the left."""
        n = max(2, int(self.length / step))
        span = self.length / n
        count = n if self.closed else n + 1
        return Path([self.at(i * span) + self.normal(i * span) * distance for i in range(count)], self.closed)

    def locate(self, x, y):
        """(distance to the path, distance travelled at the closest point)."""
        best, along = 1e18, 0.0
        for ax, ay, abx, aby, d2, start in self.segments:
            px, py = x - ax, y - ay
            t = 0.0 if d2 == 0 else (px * abx + py * aby) / d2
            t = 0.0 if t < 0.0 else 1.0 if t > 1.0 else t
            dx, dy = px - abx * t, py - aby * t
            d = dx * dx + dy * dy
            if d < best:
                best, along = d, start + t * math.sqrt(d2)
        return math.sqrt(best), along

    def distance(self, x, y):
        return self.locate(x, y)[0]


class Plot:
    """An oriented rectangle: width along its local X, depth along local Y, front facing local -Y."""

    def __init__(self, x, y, w, d, angle=0.0):
        self.x, self.y, self.w, self.d, self.angle = x, y, w, d, angle

    def world(self, lx, ly):
        c, s = math.cos(self.angle), math.sin(self.angle)
        return self.x + lx * c - ly * s, self.y + lx * s + ly * c

    def contains(self, x, y, margin=0.0):
        c, s = math.cos(self.angle), math.sin(self.angle)
        dx, dy = x - self.x, y - self.y
        return abs(dx * c + dy * s) <= self.w / 2 + margin and abs(-dx * s + dy * c) <= self.d / 2 + margin

    def corners(self, margin=0.0):
        w, d = self.w / 2 + margin, self.d / 2 + margin
        return [self.world(sx * w, sy * d) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]

    def outline(self, step=0.8):
        pts = []
        c = self.corners()
        for (ax, ay), (bx, by) in zip(c, c[1:] + c[:1]):
            n = max(1, int(math.hypot(bx - ax, by - ay) / step))
            pts += [(ax + (bx - ax) * i / n, ay + (by - ay) * i / n) for i in range(n)]
        return pts + [(self.x, self.y)]

    def overlaps(self, other, margin):
        a, b = self.corners(margin), other.corners()
        for poly in (a, b):
            for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
                nx, ny = y0 - y1, x1 - x0
                pa = [nx * x + ny * y for x, y in a]
                pb = [nx * x + ny * y for x, y in b]
                if max(pa) <= min(pb) or max(pb) <= min(pa):
                    return False
        return True


class Layout:
    """
    Reserved footprints, the corridors (path, half width) nothing may be built in, and optionally a
    `blocked(x, y)` test for other land that cannot be built on, such as a lake.
    """

    def __init__(self, corridors, blocked=None):
        self.corridors = corridors
        self.blocked = blocked
        self.plots = []

    def fits(self, plot, margin=0.25):
        if any(max(abs(x), abs(y)) > EDGE - 0.6 for x, y in plot.corners()):
            return False
        if any(plot.overlaps(other, margin) for other in self.plots):
            return False
        reach = math.hypot(plot.w, plot.d) / 2
        near = []
        for path, gap in self.corridors:
            distance = path.distance(plot.x, plot.y)
            if distance < gap:
                return False
            if distance < gap + reach:  # farther away, no part of the plot can touch the corridor
                near.append((path, gap))
        if near or self.blocked:
            for x, y in plot.outline():
                if any(path.distance(x, y) < gap for path, gap in near) or (self.blocked and self.blocked(x, y)):
                    return False
        return True

    def take(self, plot, margin=0.25):
        if not self.fits(plot, margin):
            return False
        self.plots.append(plot)
        return True

    def reserve(self, plot, label):
        if not self.take(plot, 0.2):
            raise ValueError(f"{label} does not fit its plot")
        return plot

    def scatter(self, rng, count, size, build, region, margin=0.2, tries=3000):
        """Places up to `count` small square props in free land where `region(x, y)` holds."""
        placed = 0
        for _ in range(tries):
            if placed >= count:
                break
            x, y = rng.uniform(-EDGE, EDGE), rng.uniform(-EDGE, EDGE)
            if not region(x, y):
                continue
            angle = rng.uniform(-0.25, 0.25)
            if self.take(Plot(x, y, size, size, angle), margin):
                build(x, y, angle)
                placed += 1
        return placed


# ---------------------------------------------------------------------------
# Greenery
# ---------------------------------------------------------------------------

def tree(bm, rng, x, y, z, kind):
    r = rng.uniform(0.85, 1.35)
    if kind == "poplar":
        add_cylinder(bm, (x, y, z + 0.5), 0.22, 1.0, segments=5)
        tall = rng.uniform(3.2, 4.8)
        add_cylinder(bm, (x, y, z + 1.0 + tall * 0.3), r * 0.62, tall * 0.6, segments=6)
        add_cone(bm, (x, y, z + 1.0 + tall * 0.8), r * 0.62, 0.05, tall * 0.4, segments=6)
    elif kind == "conifer":
        add_cylinder(bm, (x, y, z + 0.35), 0.22, 0.7, segments=5)
        for i, share in enumerate((1.0, 0.75)):
            add_cone(bm, (x, y, z + 1.4 + i * 1.1), r * share, 0.05, 1.7, segments=7)
    else:
        trunk = rng.uniform(1.1, 1.7)
        add_cylinder(bm, (x, y, z + trunk / 2), 0.24, trunk, segments=5)
        crown = rng.uniform(0.8, 1.2)
        add_cone(bm, (x, y, z + trunk + crown * 0.35), r * 0.55, r, crown * 0.7, segments=7)
        add_cone(bm, (x, y, z + trunk + crown * 1.2), r, r * 0.4, crown, segments=7)


def wheel(bm, x, y, r, width=0.42):
    add_cylinder(bm, (x, y, r), r, width, segments=12, rot=(math.pi / 2, 0, 0))
    add_cylinder(bm, (x, y + math.copysign(width / 2 + 0.01, y), r), r * 0.45, 0.12, segments=8, rot=(math.pi / 2, 0, 0))


# ---------------------------------------------------------------------------
# Animation
# ---------------------------------------------------------------------------

def follow(path, start, travel, axle, z):
    """
    Pose along a path for loop fraction f in 0..1: two axles ride the path, so the vehicle turns and,
    when `z` is a function of distance, pitches with the road.
    """
    height = z if callable(z) else (lambda s: z)

    def pose(f):
        s = start + travel * f
        nose, tail = path.at(s + axle), path.at(s - axle)
        mid = (nose + tail) * 0.5
        rise = height(s + axle) - height(s - axle)
        pitch = -math.atan2(rise, math.hypot(nose.x - tail.x, nose.y - tail.y))
        return ((mid.x, mid.y, (height(s + axle) + height(s - axle)) / 2),
                math.atan2(nose.y - tail.y, nose.x - tail.x), pitch)

    return pose


def animate(obj, pose):
    """Keys location, pitch and heading over one loop with linear interpolation."""
    previous = None
    for step in range(0, FRAMES + 1, 4):
        location, heading, pitch = pose(step / FRAMES)
        if previous is not None:
            while heading - previous > math.pi:
                heading -= math.tau
            while heading - previous < -math.pi:
                heading += math.tau
        previous = heading
        obj.location = location
        obj.rotation_euler = (0.0, pitch, heading)
        obj.keyframe_insert("location", frame=step + 1)
        obj.keyframe_insert("rotation_euler", frame=step + 1)
    for layer in obj.animation_data.action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    for key in curve.keyframe_points:
                        key.interpolation = "LINEAR"


# ---------------------------------------------------------------------------
# Checks
# ---------------------------------------------------------------------------

def check_clearance(statics, movers):
    """(mover, frame, other) wherever a visible vehicle's triangles cross anything."""
    scene = bpy.context.scene

    def tree_of(obj):
        verts = [obj.matrix_world @ v.co for v in obj.data.vertices]
        return BVHTree.FromPolygons(verts, [list(p.vertices) for p in obj.data.polygons]), verts

    scene.frame_set(1)
    fixed = [(o.name, tree_of(o)[0]) for o in statics]
    problems = []
    for frame in range(1, FRAMES + 1, 2):
        scene.frame_set(frame)
        trees = [(m, *tree_of(m)) for m in movers]
        for i, (mover, mine, verts) in enumerate(trees):
            others = fixed + [(o.name, theirs) for o, theirs, _ in trees[i + 1:]]
            for name, other in others:
                pairs = mine.overlap(other)
                if not pairs:
                    continue
                # Outside the plinth the viewer clips the vehicle away, so contact there is invisible.
                if any(max(abs(verts[v].x), abs(verts[v].y)) <= CLIP
                       for p, _ in pairs for v in mover.data.polygons[p].vertices):
                    problems.append((mover.name, frame, name))
    scene.frame_set(1)
    return problems


def check_floating(statics):
    """Loose parts that neither rest on the plinth nor touch anything that does."""
    parts = []  # (object name, verts, polygons)
    for obj in statics:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        seen = set()
        for start in bm.verts:
            if start in seen:
                continue
            seen.add(start)
            stack, group = [start], []
            while stack:
                v = stack.pop()
                group.append(v)
                for e in v.link_edges:
                    o = e.other_vert(v)
                    if o not in seen:
                        seen.add(o)
                        stack.append(o)
            index = {v: i for i, v in enumerate(group)}
            faces = {f for v in group for f in v.link_faces}
            parts.append((obj.name, [v.co.copy() for v in group], [[index[v] for v in f.verts] for f in faces]))
        bm.free()

    boxes = [(Vector(map(min, zip(*v))), Vector(map(max, zip(*v)))) for _, v, _ in parts]
    trees = [BVHTree.FromPolygons(v, f) for _, v, f in parts]
    # Parts that rest flush on each other share a plane, which triangle overlap misses: test them lowered too.
    lowered = [BVHTree.FromPolygons([c - Vector((0.013, 0.011, 0.05)) for c in v], f) for _, v, f in parts]

    # A coarse grid keeps the neighbour search linear.
    cells = {}
    for i, (lo, hi) in enumerate(boxes):
        for cx in range(int((lo.x - 0.1) // 6), int((hi.x + 0.1) // 6) + 1):
            for cy in range(int((lo.y - 0.1) // 6), int((hi.y + 0.1) // 6) + 1):
                cells.setdefault((cx, cy), []).append(i)
    neighbours = [set() for _ in parts]
    for members in cells.values():
        for a in members:
            neighbours[a].update(members)

    def touch(a, b):
        if any(boxes[a][0][k] > boxes[b][1][k] + 0.06 or boxes[b][0][k] > boxes[a][1][k] + 0.06 for k in range(3)):
            return False
        return bool(trees[a].overlap(trees[b]) or trees[a].overlap(lowered[b]) or lowered[a].overlap(trees[b]))

    supported = {i for i, (lo, _) in enumerate(boxes) if lo.z <= 0.05}
    frontier = list(supported)
    while frontier:
        a = frontier.pop()
        for b in neighbours[a]:
            if b not in supported and touch(a, b):
                supported.add(b)
                frontier.append(b)
    return len(parts), [(parts[i][0], tuple(round(c, 1) for c in boxes[i][0]), tuple(round(c, 1) for c in boxes[i][1]))
                        for i in range(len(parts)) if i not in supported]


# ---------------------------------------------------------------------------
# Sector assembly
# ---------------------------------------------------------------------------

def collection(name):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(col)
    return col


def material(name, rgba):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        shader = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        shader.inputs["Base Color"].default_value = rgba
        mat.diffuse_color = rgba
    return mat


# Viewport colours only: the web app assigns its own materials by name prefix.
PALETTE = {
    "Plinth_": ("Mat_Plinth", (0.12, 0.22, 0.34, 1.0)),
    "Terrain_": ("Mat_Terrain", (0.17, 0.42, 0.69, 1.0)),
    "Water_": ("Mat_Water", (0.10, 0.29, 0.44, 1.0)),
    "Struct_": ("Mat_Structure", (0.22, 0.84, 1.0, 1.0)),
    "Landmark_": ("Mat_Utility", (0.51, 0.43, 0.96, 1.0)),
    "Util_": ("Mat_Utility", (0.51, 0.43, 0.96, 1.0)),
    "Anim_": ("Mat_Utility", (0.51, 0.43, 0.96, 1.0)),
    "Callout_": ("Mat_Callout", (1.0, 0.72, 0.30, 0.25)),
}


def note(text):
    """Writes an Outliner note, replacing an older one with the same NOTE_xx number."""
    number = text.split(" ", 1)[0]
    for obj in list(bpy.data.objects):
        if obj.name.split(" ", 1)[0] == number and obj.name != text:
            bpy.data.objects.remove(obj, do_unlink=True)
    if text not in bpy.data.objects:
        empty = bpy.data.objects.new(text, None)
        empty.empty_display_size = 0.01
        empty.hide_viewport = empty.hide_render = True
        collection("00_NOTES (Not Exported)").objects.link(empty)


class Sector:
    """Rebuilds Sector_<code> in the open file and runs the checks when finished."""

    def __init__(self, code):
        self.code = code
        scene = bpy.context.scene
        scene.frame_start, scene.frame_end = 1, FRAMES
        name = f"Sector_{code}"
        self.col = collection(name)
        self.root = bpy.data.objects.get(name)
        if self.root is None:
            self.root = bpy.data.objects.new(name, None)
            self.root.empty_display_size = 1.2
            self.col.objects.link(self.root)
        for obj in list(self.root.children):
            action = obj.animation_data.action if obj.animation_data else None
            mesh = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            if mesh.users == 0:
                bpy.data.meshes.remove(mesh)
            if action and action.users == 0:
                bpy.data.actions.remove(action)
        self.parts = {}
        self.statics = []
        self.movers = []
        plinth = bmesh.new()
        add_plinth(plinth)
        self.statics.append(self.emit(f"Plinth_{code}", plinth))

    def part(self, name):
        """The bmesh that becomes the object `<name>`."""
        if name not in self.parts:
            self.parts[name] = bmesh.new()
        return self.parts[name]

    def emit(self, name, bm, smooth=True):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(name, mesh)
        self.col.objects.link(obj)
        obj.parent = self.root
        mesh.materials.append(material(*next(v for k, v in PALETTE.items() if name.startswith(k))))
        if smooth:
            # Shade smooth, then split hard edges so bevels and cylinders never smear normals.
            for polygon in mesh.polygons:
                polygon.use_smooth = True
            split = obj.modifiers.new("EdgeSplit", "EDGE_SPLIT")
            split.split_angle = math.radians(38.0)
            obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL").keep_sharp = True
        return obj

    def vehicle(self, name, build, pose):
        bm = bmesh.new()
        build(bm)
        obj = self.emit(name, bm)
        animate(obj, pose)
        self.movers.append(obj)

    def finish(self, callout, center, size):
        """Emits the static parts and the callout box, then prints counts and check results."""
        for name, bm in self.parts.items():
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            # Ground and water stay exact: vehicles ride only millimetres above them.
            if not name.startswith(("Terrain_", "Water_")):
                pairs = resolve_coplanar(bm)
                if pairs:
                    print(f"  {name}: pulled apart {pairs} coplanar overlaps")
                separate_skins(bm)
            self.statics.append(self.emit(name, bm))
        box = bmesh.new()
        add_box(box, center, size)
        self.emit(callout, box, smooth=False)

        problems = check_clearance(self.statics, self.movers)
        total_parts, floating = check_floating(self.statics)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        counts = {}
        for obj in self.root.children:
            evaluated = obj.evaluated_get(depsgraph)
            mesh = evaluated.to_mesh()
            mesh.calc_loop_triangles()
            counts[obj.name] = len(mesh.loop_triangles)
            evaluated.to_mesh_clear()
        total = sum(counts.values())
        for name, tris in sorted(counts.items()):
            print(f"  {name:26s} {tris:6d}")
        print(f"[{self.code}] {total} tris{' OVER BUDGET' if total > BUDGET else ''} | "
              f"clearance problems {len(problems)} | parts {total_parts}, floating {len(floating)}")
        for item in problems[:12] + floating[:12]:
            print("    ", item)
        return {"triangles": total, "problems": problems, "floating": floating}
