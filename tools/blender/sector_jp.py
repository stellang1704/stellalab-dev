"""
Sector_JP — a stylised Toyohashi ("High-Density Towers & Viaduct Discontinuity").

A Shinkansen viaduct cuts the city, two streetcars pass beneath it, with dense towers, the station,
the Yoshida castle turret on the Toyo river and a silo terminal. The viaduct, the streetcar street
and the river are keep-out corridors. Run through build_spatial_dioramas.py.
"""

import math
import random

from mathutils import Vector

from diorama_kit import (
    EDGE, Layout, Path, Plot, Sector, add_box, add_cone, add_cylinder, add_strut, catmull, follow, gable_roof,
    note, slab, solid, stamp, tree, wheel,
)

SEED = 1906  # Toyohashi became a city
rng = random.Random(SEED)

G = 0.6
DECK = 12.0                    # top of the viaduct deck
DECK_HALF = 4.0
TRACK = 1.7                    # half distance between track centres, on the viaduct and the street
STREET_HALF = 4.4
RAIL_LIFT = 0.2                # rail head above the deck or the street
RIVER_HALF = 3.6

VIADUCT = Path([Vector((-80.0 + i * 8.0, 6.5 - (-80.0 + i * 8.0) * 0.19, 0.0)) for i in range(21)])
STREET = Path(catmull([(-9, -62), (-8, -44), (-5, -28), (-2, -14), (0.5, 0), (3, 14), (7, 28), (10, 44), (11, 62)], False))
RIVER = Path(catmull([(-52, -3), (-40, 3), (-29, 10), (-20, 18), (-15, 28), (-13, 41), (-12, 54)], False))


def ribbon(bm, path, left, right, z0, z1, step):
    n = int(path.length / step)
    for i in range(n):
        s0, s1 = path.length * i / n, path.length * (i + 1) / n
        a, b, na, nb = path.at(s0), path.at(s1), path.normal(s0), path.normal(s1)
        if max(abs(a.x), abs(a.y), abs(b.x), abs(b.y)) > EDGE:
            continue
        ring = [a + na * left, b + nb * left, b + nb * right, a + na * right]
        slab(bm, [(p.x, p.y) for p in ring], z0, z1)


def clipped_line(bm, path, offset, z0, z1, width):
    """One straight bar along the straight viaduct, trimmed to the plinth."""
    inside = [s for s in (path.length * i / 400 for i in range(401))
              if max(abs(c) for c in (path.at(s) + path.normal(s) * offset).xy) <= EDGE - 0.2]
    a = path.at(inside[0]) + path.normal(inside[0]) * offset
    b = path.at(inside[-1]) + path.normal(inside[-1]) * offset
    add_box(bm, ((a.x + b.x) / 2, (a.y + b.y) / 2, (z0 + z1) / 2), (math.hypot(b.x - a.x, b.y - a.y), width, z1 - z0),
            rot_z=math.atan2(b.y - a.y, b.x - a.x))


def build_ground(terrain, water):
    # Land south-east of the river, and the far bank in the north-west corner
    def bank(offset):
        pts = [RIVER.at(RIVER.length * i / 40) + RIVER.normal(RIVER.length * i / 40) * offset for i in range(41)]
        clamp = lambda p: (max(-EDGE, min(EDGE, p.x)), max(-EDGE, min(EDGE, p.y)))
        out = []
        for p in map(clamp, pts):
            if not out or math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) > 0.2:
                out.append(p)
        return out

    town, far = bank(-RIVER_HALF), bank(RIVER_HALF)
    slab(terrain, town + [(EDGE, EDGE), (EDGE, -EDGE), (-EDGE, -EDGE)], 0.0, G)
    slab(terrain, far + [(-EDGE, EDGE)], 0.0, G)
    # One strip with shared vertices: separate segments would draw a line across the water at every joint,
    # and a single outline would overlap itself where the banks meet the map edge.
    clamp = lambda v: max(-EDGE, min(EDGE, v))
    verts = {}

    def vert(point, z):
        key = (round(clamp(point.x), 3), round(clamp(point.y), 3), z)
        if key not in verts:
            verts[key] = water.verts.new(key)
        return verts[key]

    def face(corners):
        ring = list(dict.fromkeys(vert(p, z) for p, z in corners))  # clamping can merge corners
        if len(ring) > 2 and water.faces.get(ring) is None:
            water.faces.new(ring)

    for i in range(40):
        s0, s1 = RIVER.length * i / 40, RIVER.length * (i + 1) / 40
        (a, b), (c, d) = [[RIVER.at(s) + RIVER.normal(s) * side for side in (-RIVER_HALF, RIVER_HALF)] for s in (s0, s1)]
        if not any(max(abs(p.x), abs(p.y)) <= EDGE for p in (a, b, c, d)):
            continue
        face(((a, 0.14), (c, 0.14), (d, 0.14), (b, 0.14)))
        for p, q in ((a, c), (b, d)):  # the sides along both banks
            face(((p, 0.0), (q, 0.0), (q, 0.14), (p, 0.14)))
    # Kerbs and tram rails along the street
    for side in (-1, 1):
        ribbon(terrain, STREET, side * STREET_HALF, side * (STREET_HALF + 0.9), G - 0.02, G + 0.25, 2.4)
    for track in (-TRACK, TRACK):
        for rail in (-0.62, 0.62):
            ribbon(terrain, STREET, track + rail - 0.11, track + rail + 0.11, G - 0.02, G + RAIL_LIFT, 2.4)


def build_viaduct(bm, layout):
    clipped_line(bm, VIADUCT, 0.0, DECK - 1.0, DECK, DECK_HALF * 2)
    for side in (-1, 1):
        clipped_line(bm, VIADUCT, side * (DECK_HALF - 0.22), DECK - 0.05, DECK + 1.1, 0.44)
        clipped_line(bm, VIADUCT, side * 1.3, DECK - 1.7, DECK - 0.9, 0.8)  # girders
    for track in (-TRACK, TRACK):
        for rail in (-0.65, 0.65):
            clipped_line(bm, VIADUCT, track + rail, DECK - 0.05, DECK + RAIL_LIFT, 0.22)
    angle = math.atan2(VIADUCT.points[1].y - VIADUCT.points[0].y, VIADUCT.points[1].x - VIADUCT.points[0].x)
    s = 4.0
    while s < VIADUCT.length:
        p = VIADUCT.at(s)
        if max(abs(p.x), abs(p.y)) < EDGE - 2.5 and STREET.distance(p.x, p.y) > STREET_HALF + 2.4 and RIVER.distance(p.x, p.y) > RIVER_HALF + 1.5:
            add_box(bm, (p.x, p.y, G + (DECK - 1.6 - G) / 2), (1.7, 2.6, DECK - 1.6 - G), rot_z=angle, bevel=0.2)
            add_box(bm, (p.x, p.y, DECK - 1.85), (2.0, 6.6, 0.75), rot_z=angle)
            layout.plots.append(Plot(p.x, p.y, 2.4, DECK_HALF * 2, angle))
        s += 9.0
    # Catenary portals: masts outside the parapets, one beam above both pantographs
    s = 6.0
    while s < VIADUCT.length:
        p, n = VIADUCT.at(s), VIADUCT.normal(s)
        if max(abs(p.x), abs(p.y)) < EDGE - 4.5:
            for side in (-1, 1):
                q = p + n * side * (DECK_HALF - 0.22)
                add_box(bm, (q.x, q.y, DECK + 3.3), (0.4, 0.4, 5.4))
            add_box(bm, (p.x, p.y, DECK + 5.9), (0.4, DECK_HALF * 2, 0.4), rot_z=angle)
        s += 13.0


# ---------------------------------------------------------------------------
# Buildings
# ---------------------------------------------------------------------------

def roof_plant(bm, w, d, h, kind):
    add_box(bm, (0, 0, h + 0.25), (w + 0.3, d + 0.3, 0.5))
    if kind == "tank":
        for sx in (-0.6, 0.6):
            for sy in (-0.6, 0.6):
                add_box(bm, (sx, sy, h + 0.95), (0.4, 0.4, 1.0))
        add_cylinder(bm, (0, 0, h + 2.0), 1.0, 1.4, segments=10)
        add_cone(bm, (0, 0, h + 3.0), 1.15, 0.1, 0.6, segments=10)
    elif kind == "mast":
        add_box(bm, (0, 0, h + 1.0), (w * 0.4, d * 0.4, 1.1))
        add_cone(bm, (0, 0, h + 3.3), 0.4, 0.2, 3.6, segments=6)
        for z, r in ((h + 3.0, 0.75), (h + 3.9, 0.5)):  # antenna drums
            add_cylinder(bm, (0, 0, z), r, 0.4, segments=8)
    elif kind == "pad":
        add_cylinder(bm, (0, 0, h + 0.75), min(w, d) * 0.46, 0.5, segments=16)
        for x in (-0.8, 0.8):
            add_box(bm, (x, 0, h + 1.1), (0.4, 1.8, 0.2))
        add_box(bm, (0, 0, h + 1.1), (1.4, 0.4, 0.2))
    else:
        for x, y in ((-w * 0.2, d * 0.15), (w * 0.22, -d * 0.18), (w * 0.05, d * 0.25)):
            add_box(bm, (x, y, h + 0.85), (w * 0.22, d * 0.2, 0.75), bevel=0.1)


def tower(bm, w, d, h, style):
    """Local frame: entrance on -Y, ground at z = 0."""
    if style == "stack":
        z = 0.0
        for i, share in enumerate((1.0, 0.78, 0.56)):
            tier = h * (0.5, 0.31, 0.19)[i]
            add_box(bm, (0, 0, z + tier / 2), (w * share, d * share, tier))
            for k in range(1, int(tier / 2.1) + 1):
                add_box(bm, (0, 0, z + k * 2.1 - 0.3), (w * share + 0.3, d * share + 0.3, 0.4))
            z += tier
        roof_plant(bm, w * 0.56, d * 0.56, h, rng.choice(("mast", "tank")))
        return
    add_box(bm, (0, 0, h / 2), (w, d, h))
    add_box(bm, (0, 0, 1.4), (w + 0.7, d + 0.7, 2.8), bevel=0.12)       # podium
    add_box(bm, (0, -d / 2 - 0.5, 3.0), (w * 0.8, 1.2, 0.4))           # entrance canopy
    floors = int((h - 3.4) / 2.2)
    if style == "band":
        for k in range(floors):
            add_box(bm, (0, 0, 4.0 + k * 2.2), (w + 0.28, d + 0.28, 0.55))
    elif style == "fin":
        # Fins stop 6 cm under the roof and the outer pair stands 4 cm proud of the walls, so no fin face
        # lies in the plane of the body's roof or sides (coplanar layers flicker in the hologram).
        fins = int(w / 1.5)
        for i in range(fins + 1):
            x = -w / 2 + 0.2 + i * (w - 0.4) / fins
            x += 0.04 * ((i == fins) - (i == 0))
            add_box(bm, (x, 0, (h + 2.74) / 2), (0.4, d + 0.5, h - 2.86))
        for i in range(1, int(d / 1.8)):
            y = -d / 2 + i * d / int(d / 1.8)
            add_box(bm, (0, y, (h + 2.74) / 2), (w + 0.5, 0.4, h - 2.86))
        for k in range(1, 3):
            add_box(bm, (0, 0, 2.8 + k * (h - 2.8) / 3), (w + 0.7, d + 0.7, 0.45))
    elif style == "slab":
        for k in range(floors):
            z = 3.7 + k * 2.2
            for face in (-1, 1):
                add_box(bm, (0, face * (d / 2 + 0.4), z), (w - 0.5, 0.85, 0.4))
                add_box(bm, (0, face * (d / 2 + 0.7), z + 0.5), (w - 0.5, 0.16, 0.6))  # parapet 4.5 cm inside the slab edge
        for x in (-w / 2, 0.0, w / 2):
            add_box(bm, (x, 0, h / 2 + 1.37), (0.4, d + 1.7, h - 2.86))  # 6 cm under the roof plane
    if rng.random() < 0.35:
        add_box(bm, (w / 2 + 0.5, -d * 0.22, h * rng.uniform(0.4, 0.62)), (0.7, 0.9, h * rng.uniform(0.2, 0.34)))
    roof_plant(bm, w, d, h, rng.choice(("tank", "mast", "units", "units", "pad")))


def shop(bm, w, d, floors):
    h = floors * 2.4
    add_box(bm, (0, 0, h / 2), (w, d, h))
    add_box(bm, (0, 0, h + 0.18), (w + 0.3, d + 0.3, 0.4))
    add_box(bm, (0, -d / 2, 1.0), (w - 0.8, 0.3, 1.8))
    solid(bm, [(-w / 2 + 0.2, -d / 2, 2.0), (w / 2 - 0.2, -d / 2, 2.0), (w / 2 - 0.2, -d / 2 - 1.0, 2.0), (-w / 2 + 0.2, -d / 2 - 1.0, 2.0)],
          [(-w / 2 + 0.2, -d / 2, 2.65), (w / 2 - 0.2, -d / 2, 2.65), (w / 2 - 0.2, -d / 2 - 1.0, 2.25), (-w / 2 + 0.2, -d / 2 - 1.0, 2.25)])
    for level in range(1, floors):
        for i in range(max(2, int(w / 1.6))):
            x = (w - 0.6) * ((i + 0.5) / max(2, int(w / 1.6)) - 0.5)
            add_box(bm, (x, -d / 2, level * 2.4 + 1.2), (0.75, 0.24, 1.2))
            add_box(bm, (x, d / 2, level * 2.4 + 1.2), (0.75, 0.24, 1.2))
    add_box(bm, (rng.uniform(-0.3, 0.3) * w, -d / 2 - 0.15, h + 0.75), (w * 0.5, 0.4, 1.0))  # signboard
    add_box(bm, (rng.uniform(-0.25, 0.25) * w, d * 0.12, h + 0.7), (1.0, 0.9, 0.7), bevel=0.1)


def station(bm):
    """The station hall with its roof ribs and a bus canopy."""
    w, d, h = 17.0, 7.0, 6.4
    add_box(bm, (0, 0, h / 2), (w, d, h), bevel=0.3)
    for k in (2.3, 4.5):
        add_box(bm, (0, 0, k), (w + 0.35, d + 0.35, 0.45))
    for i in range(12):
        x = -w / 2 + 0.7 + i * (w - 1.4) / 11
        add_box(bm, (x, 0, h / 2 + 0.175), (0.4, d + 0.5, h - 0.45))  # top 5 cm under the roof plane
    for i in range(7):
        x = -w / 2 + 1.6 + i * (w - 3.2) / 6
        add_cylinder(bm, (x, 0, h), 0.75, d * 0.8, segments=10, rot=(math.pi / 2, 0, 0))
    add_cylinder(bm, (0, -d / 2 - 0.1, 5.5), 0.85, 0.3, segments=16, rot=(math.pi / 2, 0, 0))
    add_box(bm, (0, -d / 2 - 2.0, 3.0), (w * 0.8, 3.2, 0.4))
    for x in (-w * 0.36, -w * 0.12, w * 0.12, w * 0.36):
        add_box(bm, (x, -d / 2 - 3.3, 1.5), (0.4, 0.4, 3.0))


def castle(bm):
    """The Yoshida castle corner turret: stone base, three white storeys and flared roofs."""
    def frustum(z0, z1, w0, w1, d0, d1):
        solid(bm, [(-w0 / 2, -d0 / 2, z0), (w0 / 2, -d0 / 2, z0), (w0 / 2, d0 / 2, z0), (-w0 / 2, d0 / 2, z0)],
              [(-w1 / 2, -d1 / 2, z1), (w1 / 2, -d1 / 2, z1), (w1 / 2, d1 / 2, z1), (-w1 / 2, d1 / 2, z1)])

    frustum(0.0, 3.6, 11.0, 8.6, 9.6, 7.4)
    z, w, d = 3.6, 7.6, 6.4
    for tier, h in enumerate((2.8, 2.4, 2.0)):
        add_box(bm, (0, 0, z + h / 2), (w, d, h))
        for i in range(int(w / 1.5)):
            x = (w - 1.0) * ((i + 0.5) / int(w / 1.5) - 0.5)
            for face in (-1, 1):
                add_box(bm, (x, face * d / 2, z + h * 0.5), (0.55, 0.28, h * 0.45))
        z += h
        frustum(z - 0.1, z + 0.35, w + 2.2, w + 2.0, d + 2.2, d + 2.0)  # eaves
        frustum(z + 0.35, z + 1.15, w + 2.0, w - 1.4, d + 2.0, d - 1.4)
        z += 0.9
        w, d = w - 1.8, d - 1.6
    gable_roof(bm, w + 1.4, d + 1.2, z, 1.6, ridge_along_x=True)
    for x in (-w / 2 - 0.5, w / 2 + 0.5):
        add_box(bm, (x, 0, z + 1.75), (0.4, 0.4, 0.8))


def silos(bm):
    for i, (x, y, h) in enumerate(((-4.2, 2.8, 15.0), (3.0, 3.2, 17.5), (-3.6, -4.0, 13.0), (3.6, -3.8, 15.5))):
        add_cylinder(bm, (x, y, h / 2), 3.0, h, segments=16)
        for z in (h * 0.33, h * 0.66, h):
            add_cylinder(bm, (x, y, z), 3.25, 0.4, segments=16)
        add_cone(bm, (x, y, h + 0.9), 3.0, 0.5, 1.5, segments=16)
        add_cylinder(bm, (x, y, h + 2.0), 0.6, 0.9, segments=8)
        for k in range(int(h / 1.4)):
            add_box(bm, (x - 3.1, y, 0.9 + k * 1.4), (0.5, 0.9, 0.2))
        add_box(bm, (x - 3.3, y - 0.5, h / 2), (0.2, 0.2, h))
        add_box(bm, (x - 3.3, y + 0.5, h / 2), (0.2, 0.2, h))
    add_strut(bm, (-4.2, 2.8, 17.6), (3.0, 3.2, 20.1), thickness=0.6)
    add_strut(bm, (3.0, 3.2, 20.1), (3.6, -3.8, 18.1), thickness=0.6)
    add_strut(bm, (-8.6, -8.0, 0.2), (-4.2, 2.8, 17.0), thickness=0.8)


def containers(bm, count):
    for i in range(count):
        add_box(bm, ((i % 2) * 0.35, (i % 3) * 1.45 - 1.45, 0.65 + (i // 3) * 1.3), (3.8, 1.3, 1.25), bevel=0.06)


def car(bm):
    add_box(bm, (0, 0, 0.62), (3.4, 1.6, 0.65), bevel=0.2)
    add_box(bm, (-0.2, 0, 1.2), (1.8, 1.45, 0.65), bevel=0.22)
    for x in (-1.1, 1.1):
        for y in (-0.72, 0.72):
            wheel(bm, x, y, 0.34, width=0.3)


# ---------------------------------------------------------------------------
# Trains (forward +X, wheels touching z = 0)
# ---------------------------------------------------------------------------

def shinkansen(bm):
    """Four cars with long noses at both ends, bogies, window strip and pantographs."""
    half, car_len, gap = 1.12, 7.2, 0.55
    centres = [(1.5 - i) * (car_len + gap) for i in range(4)]
    for index, cx in enumerate(centres):
        nose = 1 if index == 0 else -1 if index == 3 else 0
        x0 = cx - car_len / 2 + (3.0 if nose < 0 else 0.0)
        x1 = cx + car_len / 2 - (3.0 if nose > 0 else 0.0)
        mid, span = (x0 + x1) / 2, x1 - x0
        add_box(bm, (mid, 0, 1.35), (span, half * 2, 1.5), bevel=0.3)
        add_box(bm, (mid, 0, 2.3), (span - 0.1, half * 2 - 0.24, 0.65))
        add_box(bm, (mid, 0, 2.85), (span, half * 2 - 0.05, 0.55), bevel=0.25)
        for i in range(int(span / 0.95) + 1):
            x = x0 + 0.12 + i * (span - 0.24) / int(span / 0.95)
            for y in (-half + 0.08, half - 0.08):
                add_box(bm, (x, y, 2.3), (0.3, 0.18, 0.65))
        for x in (x0 + 0.55, x1 - 0.55):
            for y in (-half - 0.03, half + 0.03):
                add_box(bm, (x, y, 1.65), (0.7, 0.1, 1.7))
        for x in (cx - 2.2, cx + 2.2):
            add_box(bm, (x, 0, 0.55), (1.6, half * 1.7, 0.4))
            for wx in (x - 0.5, x + 0.5):
                for y in (-0.65, 0.65):
                    add_cylinder(bm, (wx, y, 0.32), 0.32, 0.22, segments=8, rot=(math.pi / 2, 0, 0))
        if nose:
            root = cx + nose * (car_len / 2 - 3.0)
            tip = cx + nose * (car_len / 2 + 0.6)
            middle = root + nose * 1.9
            solid(bm, [(root, -half, 0.62), (middle, -0.92, 0.55), (middle, 0.92, 0.55), (root, half, 0.62)],
                  [(root, -half + 0.06, 3.1), (middle, -0.62, 2.1), (middle, 0.62, 2.1), (root, half - 0.06, 3.1)])
            solid(bm, [(middle, -0.92, 0.55), (tip, -0.22, 0.75), (tip, 0.22, 0.75), (middle, 0.92, 0.55)],
                  [(middle, -0.62, 2.1), (tip, -0.18, 1.05), (tip, 0.18, 1.05), (middle, 0.62, 2.1)])
            add_box(bm, (root + nose * 0.75, 0, 2.72), (0.95, 0.85, 0.35), bevel=0.14)  # cab canopy
        else:
            add_strut(bm, (cx - 0.8, 0, 3.1), (cx + 0.2, 0, 3.85), thickness=0.16)
            add_strut(bm, (cx + 0.2, 0, 3.85), (cx - 0.7, 0, 4.7), thickness=0.16)
            add_box(bm, (cx - 0.7, 0, 4.75), (0.4, 1.7, 0.16))
        if index < 3:
            add_box(bm, (cx - car_len / 2 - gap / 2, 0, 1.9), (gap + 0.3, 1.6, 1.9))


def streetcar(bm):
    """A single-unit Toyotetsu streetcar with a clerestory roof."""
    half, length = 1.1, 6.8
    add_box(bm, (0, 0, 1.15), (length, half * 2, 1.15), bevel=0.3)
    add_box(bm, (0, 0, 2.25), (length - 0.5, half * 2 - 0.26, 1.1))
    add_box(bm, (0, 0, 3.02), (length - 0.1, half * 2, 0.48), bevel=0.2)
    add_box(bm, (0, 0, 3.42), (length * 0.62, 1.3, 0.34), bevel=0.1)
    for i in range(7):
        x = -length / 2 + 0.4 + i * (length - 0.8) / 6
        for y in (-half + 0.07, half - 0.07):
            add_box(bm, (x, y, 2.25), (0.26, 0.16, 1.1))
    for x in (-2.2, 2.2):
        for y in (-half - 0.03, half + 0.03):
            add_box(bm, (x, y, 1.65), (0.95, 0.12, 2.1), bevel=0.04)
        add_box(bm, (x, 0, 0.5), (1.3, 1.7, 0.3))
        for wx in (x - 0.4, x + 0.4):
            for y in (-0.62, 0.62):
                wheel(bm, wx, y, 0.34, width=0.2)
    for x in (-length / 2, length / 2):
        add_box(bm, (x, 0, 0.72), (0.4, 1.6, 0.3), bevel=0.08)
        add_box(bm, (x * 0.99, 0, 2.95), (0.2, 0.9, 0.28))
        for y in (-0.65, 0.65):
            add_box(bm, (x, y, 1.2), (0.14, 0.4, 0.22))
    add_strut(bm, (-0.5, 0, 3.5), (0.5, 0, 4.3), thickness=0.16)
    add_strut(bm, (0.5, 0, 4.3), (-0.4, 0, 5.0), thickness=0.16)
    add_box(bm, (-0.4, 0, 5.05), (0.4, 1.5, 0.16))


def build():
    rng.seed(SEED)
    sector = Sector("JP")
    terrain, water = sector.part("Terrain_JP"), sector.part("Water_JP_Toyo")
    build_ground(terrain, water)
    layout = Layout([(STREET, STREET_HALF + 1.2), (RIVER, RIVER_HALF + 0.8)])
    build_viaduct(sector.part("Util_JP_Viaduct"), layout)
    layout.corridors.append((VIADUCT, DECK_HALF + 0.9))  # the piers are in; now keep buildings off the deck
    greens = sector.part("Terrain_JP_Trees")
    towers_bm, props = sector.part("Struct_JP_Towers"), sector.part("Struct_JP_Street")

    keep = layout.reserve(Plot(-28.0, 28.0, 11.6, 10.2, 0.25), "castle")
    stamp(sector.part("Landmark_JP_Castle"), castle, keep.x, keep.y, keep.angle, G)

    hall = layout.reserve(Plot(20.0, 16.0, 18.0, 12.0, -0.19), "station")
    stamp(sector.part("Landmark_JP_Station"), station, hall.x - 0.35, hall.y + 1.8, hall.angle, G)
    yard = layout.reserve(Plot(24.0, -24.0, 18.0, 17.0), "silo terminal")
    stamp(sector.part("Util_JP_Silos"), silos, yard.x + 1.0, yard.y, 0.0, G)

    # Towers: tallest in the middle distance, lower towards the default camera in the south-west.
    towers = 0
    for _ in range(40000):
        if towers >= 36:
            break
        x, y = rng.uniform(-33, 33), rng.uniform(-33, 33)
        w, d = rng.uniform(3.4, 6.0), rng.uniform(3.4, 5.4)
        s_at = STREET.locate(x, y)[1]
        t = STREET.tangent(s_at)
        angle = (math.atan2(t.y, t.x) % (math.pi / 2) if abs(x) < 15 else -0.19) + rng.uniform(-0.05, 0.05)
        plot = Plot(x, y, w + 0.8, d + 1.3, angle)
        if layout.take(plot, 0.15):
            h = rng.uniform(13.0, 36.0)
            if y < -14:
                h = min(h, 11.0 + (y + 36) * 0.45)  # the drone starts above the southern blocks
            if towers % 7 == 3 and x + y > 0:
                h = rng.uniform(34.0, 38.0)
            h = min(h, 12.0 + max(0.0, x + y + 30.0) * 0.5)  # keep the viaduct visible from the south-west
            style = rng.choice(("band", "band", "fin", "stack", "slab"))
            stamp(towers_bm, lambda bm: tower(bm, w, d, h, style), x, y, angle, G)
            towers += 1
    stacks = layout.scatter(rng, 6, 4.2, lambda x, y, a: stamp(props, lambda bm: containers(bm, rng.choice((3, 5, 6))), x, y, a, G),
                            lambda x, y: x > 6 and y < -6, 0.1, tries=12000)
    cars = layout.scatter(rng, 10, 3.6, lambda x, y, a: stamp(props, car, x, y, a + rng.choice((0.0, math.pi / 2)), G),
                          lambda x, y: True, 0.1, tries=12000)
    shops = 0
    for _ in range(40000):
        if shops >= 26:
            break
        x, y = rng.uniform(-34, 34), rng.uniform(-34, 34)
        s_at = STREET.locate(x, y)[1]
        t = STREET.tangent(s_at)
        normal = STREET.normal(s_at)
        angle = math.atan2(normal.y, normal.x) - math.pi / 2
        if normal.xy.dot(Vector((x, y)) - STREET.at(s_at).xy) < 0:
            angle += math.pi
        w, d = rng.uniform(2.6, 4.6), rng.uniform(2.4, 3.4)
        if layout.take(Plot(x, y, w + 0.3, d + 1.2, angle), 0.1):
            floors = rng.choice((1, 2, 2, 3))
            stamp(props, lambda bm: shop(bm, w, d, floors), x, y, angle, G)
            shops += 1
    trees = layout.scatter(rng, 36, 1.9, lambda x, y, a: tree(greens, rng, x, y, G, rng.choice(("round", "round", "conifer"))),
                           lambda x, y: True, 0.1, tries=20000)

    # Trains keep to the left in Japan: eastbound on the northern track, westbound on the southern one.
    rail = DECK + RAIL_LIFT + 0.05  # the viaduct rails carry up to 30 mm of skin
    east = VIADUCT.offset(TRACK, 2.0)
    west = Path(list(reversed(VIADUCT.offset(-TRACK, 2.0).points)))
    for name, track, start in (("Anim_JP_TrainA", east, 16.0), ("Anim_JP_TrainB", west, 22.0)):
        sector.vehicle(name, shinkansen, follow(track, start, track.length - 40.0, 9.0, rail))
    for name, side, start in (("Anim_JP_StreetcarA", 1, 5.0), ("Anim_JP_StreetcarB", -1, 12.0)):
        track = STREET.offset(side * TRACK)
        if side < 0:
            track = Path(list(reversed(track.points)))
        sector.vehicle(name, streetcar, follow(track, start, track.length - 18.0, 2.2, G + RAIL_LIFT + 0.02))

    print(f"[JP] towers {towers}, shops {shops}, container stacks {stacks}, cars {cars}, trees {trees}")
    note("NOTE_07 // JP: viaduct, streetcar street and river are keep-out corridors; trains clear the portals")
    middle = VIADUCT.at(VIADUCT.length / 2)
    return sector.finish("Callout_VIADUCT_01", (middle.x, middle.y, DECK), (48.0, 20.0, 14.0))
