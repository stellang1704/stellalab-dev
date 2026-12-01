"""
Sector_FI — a stylised Joensuu ("Continuous Lakeland Terrain Relief").

Rolling forested terrain, the Pielisjoki river opening into a lake, an arched road bridge, wooden
town houses and saunas. The road and the river are keep-out corridors. Run through
build_spatial_dioramas.py.
"""

import math
import random

from diorama_kit import (
    EDGE, Layout, Path, Plot, Sector, add_box, add_cone, add_cylinder, add_pitched_prism, add_strut, catmull,
    follow, gable_roof, note, pointed_window, solid, stamp, tree, wheel,
)

SEED = 1848  # Joensuu received its town charter
rng = random.Random(SEED)

G = 1.0              # town ground level
WATER_Z = 0.45
BED_Z = 0.08
DECK_Z = 4.0         # road level on the bridge
ROAD_HALF = 3.6      # two lanes
RIVER_HALF = 6.0
SPAN = (-1.0, 15.5)  # bridge abutments along X
RAMP = 17.0

ROAD = Path(catmull([(-58, -13), (-44, -12), (-32, -11), (-21, -6.5), (-10, -4), (-2, -4), (7, -4), (16.5, -4),
                     (24, -4), (34, -8), (44, -11), (58, -12)], False))
RIVER = Path(catmull([(15, 58), (14, 44), (11, 24), (7, 6), (7.5, -9), (6, -24), (2, -38), (0, -58)], False))
HILLS = ((-25, 22, 11.0, 10.0), (-10, 31, 6.5, 7.0), (27, -27, 8.5, 8.0), (33, 5, 4.5, 6.0), (-31, -29, 4.0, 7.0))
TOWN = ((-31, -27, -2, 13), (14, -22, 28, 17))  # flattened building land (x0, y0, x1, y1)

STEP = 1.5
CELLS = int(2 * EDGE / STEP)


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def road_height(x):
    if x < SPAN[0]:
        return G + (DECK_Z - G) * smooth((x - SPAN[0] + RAMP) / RAMP)
    if x > SPAN[1]:
        return G + (DECK_Z - G) * smooth((SPAN[1] + RAMP - x) / RAMP)
    return DECK_Z


def shore_distance(x, y):
    """Metres to the water's edge: negative over the lake or the river."""
    lake = (math.hypot((x - 30) / 17.0, (y - 31) / 13.0) - 1.0) * 13.0
    return min(lake, RIVER.distance(x, y) - RIVER_HALF)


def is_water(x, y):
    return shore_distance(x, y) < 0.0


def height_at(x, y):
    """Designed ground height; the mesh samples this on a grid."""
    shore = shore_distance(x, y)
    if shore < -1.5:
        return BED_Z
    hills = sum(a * math.exp(-((x - hx) ** 2 + (y - hy) ** 2) / (r * r)) for hx, hy, a, r in HILLS)
    rolling = 0.45 * (math.sin(x * 0.27 + 1.0) * math.cos(y * 0.21) + 1.0)
    z = G + hills + rolling
    for x0, y0, x1, y1 in TOWN:
        outside = math.hypot(max(x0 - x, 0, x - x1), max(y0 - y, 0, y - y1))
        z = G + (z - G) * smooth(outside / 5.0)
    # The road cuts through the hills and rides an embankment up to the bridge.
    d = ROAD.distance(x, y)
    bed = road_height(x) - 0.3
    z = bed + (z - bed) * smooth((d - ROAD_HALF - 1.2) / 4.0)
    # A sloping bank, so that the waterline follows a smooth contour instead of the grid.
    return BED_Z + (z - BED_Z) * smooth((shore + 1.5) / 3.2)


GRID = []


def ground(x, y):
    """Height of the terrain mesh itself, so that objects sit exactly on it."""
    fx = min(max((x + EDGE) / (2 * EDGE) * CELLS, 0.0), CELLS - 1e-6)
    fy = min(max((y + EDGE) / (2 * EDGE) * CELLS, 0.0), CELLS - 1e-6)
    i, j = int(fx), int(fy)
    u, v = fx - i, fy - j
    a, b, c, d = GRID[j][i], GRID[j][i + 1], GRID[j + 1][i + 1], GRID[j + 1][i]
    return a + u * (b - a) + v * (c - b) if u >= v else a + u * (c - d) + v * (d - a)


def build_terrain(terrain, water):
    at = lambda k: -EDGE + 2 * EDGE * k / CELLS
    GRID[:] = [[height_at(at(i), at(j)) for i in range(CELLS + 1)] for j in range(CELLS + 1)]
    top = [[terrain.verts.new((at(i), at(j), GRID[j][i])) for i in range(CELLS + 1)] for j in range(CELLS + 1)]
    for j in range(CELLS):
        for i in range(CELLS):
            a, b, c, d = top[j][i], top[j][i + 1], top[j + 1][i + 1], top[j + 1][i]
            terrain.faces.new((a, b, c))
            terrain.faces.new((a, c, d))
    # Skirt down to the plinth
    rim = ([top[0][i] for i in range(CELLS)] + [top[j][CELLS] for j in range(CELLS)]
           + [top[CELLS][i] for i in range(CELLS, 0, -1)] + [top[j][0] for j in range(CELLS, 0, -1)])
    low = [terrain.verts.new((v.co.x, v.co.y, 0.0)) for v in rim]
    for k in range(len(rim)):
        n = (k + 1) % len(rim)
        terrain.faces.new((rim[n], rim[k], low[k], low[n]))
    terrain.faces.new(low)

    # Water: one flat sheet over every cell that dips below the surface
    verts = {}

    def vert(i, j):
        if (i, j) not in verts:
            verts[(i, j)] = water.verts.new((at(i), at(j), WATER_Z))
        return verts[(i, j)]

    for j in range(CELLS):
        for i in range(CELLS):
            if min(GRID[j][i], GRID[j][i + 1], GRID[j + 1][i], GRID[j + 1][i + 1]) < WATER_Z:
                water.faces.new((vert(i, j), vert(i + 1, j), vert(i + 1, j + 1), vert(i, j + 1)))


def ribbon(bm, path, left, right, low, high, step=1.2, keep=lambda x: True):
    """A road-like strip following `path`; `low` and `high` give its faces as functions of X."""
    n = int(path.length / step)
    for i in range(n):
        ends = []
        for s in (path.length * i / n, path.length * (i + 1) / n):
            p, nrm = path.at(s), path.normal(s)
            ends.append((p + nrm * left, p + nrm * right, p.x))
        (a0, a1, xa), (b0, b1, xb) = ends
        if max(abs(a0.x), abs(b0.x)) > EDGE or not keep((xa + xb) / 2):
            continue
        solid(bm, [(a0.x, a0.y, low(xa)), (b0.x, b0.y, low(xb)), (b1.x, b1.y, low(xb)), (a1.x, a1.y, low(xa))],
              [(a0.x, a0.y, high(xa)), (b0.x, b0.y, high(xb)), (b1.x, b1.y, high(xb)), (a1.x, a1.y, high(xa))])


def build_road_and_bridge(road, bridge):
    dry = lambda x: x < SPAN[0] or x > SPAN[1]
    ribbon(road, ROAD, -ROAD_HALF, ROAD_HALF, lambda x: road_height(x) - 0.55, lambda x: road_height(x) + 0.12, keep=dry)
    for side in (-1, 1):
        ribbon(road, ROAD, side * ROAD_HALF, side * (ROAD_HALF + 0.55), lambda x: road_height(x) - 0.55,
               lambda x: road_height(x) + 0.45, step=2.4, keep=dry)
    x0, x1 = SPAN
    cx, half, width = (x0 + x1) / 2, (x1 - x0) / 2, ROAD_HALF + 0.55
    add_box(bridge, (cx, -4.0, DECK_Z - 0.29), (x1 - x0 + 1.0, width * 2 + 0.2, 0.82))
    for x in (x0 + 0.2, x1 - 0.2):
        add_box(bridge, (x, -4.0, (DECK_Z - 0.6) / 2), (1.8, width * 2 + 1.0, DECK_Z - 0.6), bevel=0.2)
    arch = lambda x: DECK_Z + 0.2 + 6.4 * max(0.0, 1.0 - ((x - cx) / half) ** 2)
    n = 18
    for side in (-1, 1):
        y = -4.0 + side * width
        add_box(bridge, (cx, y, DECK_Z + 0.35), (x1 - x0, 0.45, 0.45))  # parapet and tie
        for i in range(n):
            a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
            add_strut(bridge, (a, y, arch(a)), (b, y, arch(b)), thickness=0.62)
        for i in range(2, n - 1, 2):
            x = x0 + (x1 - x0) * i / n
            add_strut(bridge, (x, y, DECK_Z), (x, y, arch(x)), thickness=0.4)
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        if arch(x) > DECK_Z + 5.2 and i % 2 == 0:  # only above the tallest vehicle
            add_strut(bridge, (x, -4.0 - width, arch(x)), (x, -4.0 + width, arch(x)), thickness=0.4)


# ---------------------------------------------------------------------------
# Buildings
# ---------------------------------------------------------------------------

def windows(bm, w, d, floors, floor_h, spacing=1.7, size=(0.7, 1.15)):
    for level in range(floors):
        z = level * floor_h + floor_h * 0.55
        for face in (-1, 1):
            n = max(2, int(w / spacing))
            for i in range(n):
                add_box(bm, ((w - 0.6) * ((i + 0.5) / n - 0.5), face * d / 2, z), (size[0], 0.24, size[1]))
            m = max(1, int(d / 2.2))
            for i in range(m):
                add_box(bm, (face * w / 2, (d - 0.8) * ((i + 0.5) / m - 0.5), z), (0.24, size[0], size[1]))


def wooden_house(bm, w, d, style):
    floors = 2 if style == "tall" else 1
    floor_h = 2.5
    h = floors * floor_h + 0.35
    add_box(bm, (0, 0, h / 2 - 0.3), (w, d, h + 0.6))
    roof = d * rng.uniform(0.32, 0.46)
    gable_roof(bm, w + 0.7, d + 0.7, h, roof, ridge_along_x=True)
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_box(bm, (sx * w / 2, sy * d / 2, h / 2), (0.4, 0.4, h))  # corner boards
    windows(bm, w, d, floors, floor_h)
    add_box(bm, (rng.uniform(-0.2, 0.2) * w, -d / 2, 1.0), (0.95, 0.36, 2.0))
    chimney_y = d * 0.18
    surface = h + roof * (1.0 - chimney_y / (d / 2 + 0.35))
    add_box(bm, (w * 0.25, chimney_y, surface + 0.35), (0.55, 0.55, 1.5))
    if style == "porch":
        add_box(bm, (0, -d / 2 - 0.75, 0.15), (w * 0.62, 1.5, 0.35))
        for x in (-w * 0.28, w * 0.28):
            add_box(bm, (x, -d / 2 - 1.25, 1.35), (0.4, 0.4, 2.5))
        solid(bm, [(-w * 0.34, -d / 2, 2.55), (w * 0.34, -d / 2, 2.55), (w * 0.34, -d / 2 - 1.55, 2.4), (-w * 0.34, -d / 2 - 1.55, 2.4)],
              [(-w * 0.34, -d / 2, 3.15), (w * 0.34, -d / 2, 3.15), (w * 0.34, -d / 2 - 1.55, 2.7), (-w * 0.34, -d / 2 - 1.55, 2.7)])
    elif style == "tall":
        add_box(bm, (0, -d * 0.3, h + roof * 0.5), (1.4, 1.3, 1.1))
        add_pitched_prism(bm, 0, -d * 0.3, h + roof * 0.5 + 0.55, 1.7, 1.7, 0.7)


def sauna(bm):
    add_box(bm, (0, 0, 0.9), (3.4, 2.8, 2.4))
    gable_roof(bm, 4.0, 3.4, 2.1, 1.2, ridge_along_x=True)
    add_box(bm, (-0.6, -1.4, 0.95), (0.8, 0.3, 1.7))
    add_box(bm, (0.9, -1.4, 1.35), (0.7, 0.24, 0.6))
    add_cylinder(bm, (0.9, 0.5, 3.0), 0.25, 1.6, segments=8)
    for i in range(4):  # firewood stack
        add_cylinder(bm, (2.2, -0.9 + i * 0.5, 0.3), 0.24, 1.0, segments=6, rot=(0, math.pi / 2, 0))


def city_hall(bm):
    """After Eliel Saarinen's town hall: a long brick block, steep roofs and a clock tower."""
    w, d, h = 17.0, 6.6, 8.2
    add_box(bm, (0, 0, h / 2), (w, d, h))
    gable_roof(bm, w, d + 0.5, h, 3.6, ridge_along_x=True)
    for sx in (-1, 1):
        add_box(bm, (sx * (w / 2 - 2.0), -0.5, h / 2 + 0.2), (4.0, d + 1.0, h + 0.4))
        gable_roof(bm, 4.4, d + 1.4, h + 0.4, 3.4, x=sx * (w / 2 - 2.0), y=-0.5)
        pointed_window(bm, sx * (w / 2 - 2.0), -d / 2 - 1.0, 5.2, 1.4, 1.8)
    for i in range(9):
        x = (w - 8.4) * ((i + 0.5) / 9 - 0.5)
        pointed_window(bm, x, -d / 2, 4.4, 0.6, 1.9)
        add_box(bm, (x, -d / 2, 1.9), (0.6, 0.3, 1.8))
        add_box(bm, (x, d / 2, 2.2), (0.6, 0.3, 1.6))
        add_box(bm, (x, d / 2, 5.6), (0.6, 0.3, 1.8))
    for sx in (-1, 1):
        for x in (sx * (w / 2 - 3.0), sx * (w / 2 - 1.0)):
            for z in (1.9, 4.6):
                add_box(bm, (x, -d / 2 - 1.0, z), (0.7, 0.3, 1.7))
    tx = 1.6
    add_box(bm, (tx, -1.4, 8.2), (4.0, 4.6, 16.4))
    add_box(bm, (tx, -1.4, 16.6), (4.7, 5.3, 0.5))
    for face, y in ((-1, -3.75), (1, 0.95)):
        add_cylinder(bm, (tx, y, 14.8), 1.15, 0.28, segments=16, rot=(math.pi / 2, 0, 0))
        for x in (-0.9, 0.9):
            pointed_window(bm, tx + x, y, 10.2, 0.7, 2.6)
    add_cylinder(bm, (tx, -1.4, 17.6), 1.9, 1.6, segments=8)
    add_cone(bm, (tx, -1.4, 20.0), 2.3, 0.7, 3.2, segments=8)
    add_cylinder(bm, (tx, -1.4, 22.2), 0.6, 1.4, segments=8)
    add_cone(bm, (tx, -1.4, 23.8), 0.85, 0.05, 1.9, segments=8)
    pointed_window(bm, tx, -3.75, 0.2, 1.8, 2.6)


def onion(bm, x, y, z, r):
    """An onion dome with its spike."""
    profile = ((0.62, 0.0), (1.0, 0.55), (0.92, 1.05), (0.45, 1.65), (0.1, 2.15))
    for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
        add_cone(bm, (x, y, z + (z0 + z1) / 2 * r), r0 * r, r1 * r, (z1 - z0) * r, segments=10)
    add_box(bm, (x, y, z + 2.15 * r + 0.55), (0.4, 0.4, 1.2))
    add_box(bm, (x, y, z + 2.15 * r + 0.75), (1.1, 0.4, 0.4))


def orthodox_church(bm):
    """The wooden church of Saint Nicholas: cross plan, central drum and an onion-domed belfry."""
    add_box(bm, (0.8, 0, 2.6), (9.6, 5.4, 5.8))
    gable_roof(bm, 9.9, 6.0, 5.5, 2.4, ridge_along_x=True, x=0.8)
    add_box(bm, (1.6, 0, 2.6), (4.2, 9.6, 5.8))
    gable_roof(bm, 4.8, 9.9, 5.5, 2.2, x=1.6)
    add_cylinder(bm, (6.0, 0, 2.2), 2.1, 4.6, segments=10)
    add_cone(bm, (6.0, 0, 5.4), 2.35, 0.1, 1.9, segments=10)
    add_cylinder(bm, (1.6, 0, 8.2), 1.8, 2.4, segments=8)
    add_cone(bm, (1.6, 0, 9.8), 2.2, 0.8, 0.9, segments=8)
    onion(bm, 1.6, 0, 10.2, 1.25)
    add_box(bm, (-5.2, 0, 4.6), (3.2, 3.4, 9.6))
    add_box(bm, (-5.2, 0, 9.5), (3.7, 3.9, 0.45))
    add_cylinder(bm, (-5.2, 0, 10.6), 1.15, 1.8, segments=8)
    add_cone(bm, (-5.2, 0, 11.9), 1.5, 0.5, 0.8, segments=8)
    onion(bm, -5.2, 0, 12.2, 0.85)
    for face in (-1, 1):
        for x in (-2.8, -1.0, 4.4):
            pointed_window(bm, x, face * 2.7, 1.4, 0.65, 2.1)
        pointed_window(bm, 1.6, face * 4.8, 1.4, 1.1, 2.4)
        pointed_window(bm, -5.2, face * 1.7, 7.0, 0.8, 1.5)
    pointed_window(bm, -6.8, 0, 0.2, 1.2, 2.2, along_x=False)


def campus_block(bm, w, d, h):
    """A modern university slab: window bands, entrance canopy and roof plant."""
    add_box(bm, (0, 0, h / 2), (w, d, h))
    floors = int(h / 2.2)
    for level in range(floors):
        z = level * h / floors + h / floors * 0.55
        add_box(bm, (0, 0, z), (w + 0.2, d - 0.8, 0.8))
        add_box(bm, (0, 0, z), (w - 0.8, d + 0.2, 0.8))
    for i in range(int(w / 2.4) + 1):
        x = -w / 2 + 0.3 + i * (w - 0.6) / int(w / 2.4)
        add_box(bm, (x, 0, h / 2), (0.4, d + 0.45, h))
    add_box(bm, (0, 0, h + 0.2), (w + 0.5, d + 0.5, 0.45))
    for x in (-w * 0.28, w * 0.18):
        add_box(bm, (x, 0, h + 0.95), (w * 0.2, d * 0.42, 1.1), bevel=0.12)
    add_box(bm, (w * 0.15, -d / 2 - 1.1, 2.6), (3.2, 2.2, 0.45))
    for x in (w * 0.15 - 1.3, w * 0.15 + 1.3):
        add_box(bm, (x, -d / 2 - 1.9, 1.3), (0.4, 0.4, 2.6))


def kiosk(bm):
    add_cylinder(bm, (0, 0, 1.1), 1.2, 2.2, segments=8)
    add_cylinder(bm, (0, 0, 2.35), 1.7, 0.4, segments=8)
    add_cone(bm, (0, 0, 3.1), 1.5, 0.05, 1.2, segments=8)


def jetty(bm, rowboat, length):
    """Local X runs from the shore out over the water; z = 0 is the water surface."""
    add_box(bm, (length / 2 - 0.5, 0, 0.55), (length + 1.0, 1.5, 0.4))
    for i in range(int(length / 2) + 1):
        for y in (-0.6, 0.6):
            add_box(bm, (0.2 + i * 2, y, 0.05), (0.4, 0.4, 1.0))
    if rowboat:
        hull = [(-1.2, -0.5), (0.5, -0.55), (1.35, 0.0), (0.5, 0.55), (-1.2, 0.5)]
        solid(bm, [(length - 1.5 + x * 0.85, 1.25 + y * 0.7, -0.05) for x, y in hull],
              [(length - 1.5 + x, 1.25 + y, 0.45) for x, y in hull])
        add_box(bm, (length - 1.4, 1.05, 0.5), (1.8, 0.45, 0.18))


def rock(bm, x, y, z):
    for _ in range(rng.choice((1, 2, 3))):
        size = (rng.uniform(0.7, 1.8), rng.uniform(0.7, 1.6), rng.uniform(0.5, 1.1))
        add_box(bm, (x + rng.uniform(-0.8, 0.8), y + rng.uniform(-0.8, 0.8), z + size[2] * 0.2), size,
                rot_z=rng.uniform(0, 3), bevel=0.22)


def spruce(bm, x, y, z):
    tall = rng.uniform(2.6, 5.0)
    r = tall * rng.uniform(0.24, 0.32)
    add_cylinder(bm, (x, y, z + 0.35), 0.22, 0.9, segments=4)
    add_cone(bm, (x, y, z + 0.6 + tall * 0.34), r, r * 0.25, tall * 0.62, segments=6)
    add_cone(bm, (x, y, z + 0.6 + tall * 0.72), r * 0.68, 0.04, tall * 0.56, segments=6)


# ---------------------------------------------------------------------------
# Vehicles (forward +X, wheels touching z = 0)
# ---------------------------------------------------------------------------

def truck_cab(bm):
    add_box(bm, (0.55, 0, 1.75), (1.9, 2.35, 1.9), bevel=0.22)
    add_box(bm, (1.62, 0, 1.2), (0.55, 2.1, 0.8), bevel=0.14)
    add_box(bm, (1.5, 0, 2.15), (0.16, 1.9, 0.75))  # windscreen frame
    add_box(bm, (0.4, 0, 2.85), (1.1, 1.9, 0.35), bevel=0.1)
    add_box(bm, (-0.45, 0, 0.85), (3.3, 1.5, 0.45))
    add_box(bm, (1.92, 0, 0.7), (0.28, 2.3, 0.32), bevel=0.08)
    add_cylinder(bm, (-0.6, 0.85, 2.0), 0.2, 2.2, segments=8)
    add_box(bm, (-1.35, 0, 1.2), (0.9, 1.7, 0.25))  # fifth wheel
    for y in (-0.8, 0.8):
        add_box(bm, (1.93, y, 1.05), (0.12, 0.4, 0.22))
    for y in (-1.35, 1.35):
        add_box(bm, (1.45, y, 2.0), (0.16, 0.3, 0.55))
    for x in (-1.3, 1.1):
        for y in (-1.0, 1.0):
            wheel(bm, x, y, 0.55)


def truck_trailer(bm):
    add_box(bm, (0, 0, 1.05), (6.2, 1.5, 0.35))
    for x in (-2.8, -0.9, 1.0, 2.9):
        add_box(bm, (x, 0, 1.3), (0.4, 2.4, 0.25))
        for y in (-1.15, 1.15):
            add_box(bm, (x, y, 2.05), (0.4, 0.4, 1.6))
    for y, z in ((-0.65, 1.68), (0.0, 1.68), (0.65, 1.68), (-0.33, 2.22), (0.33, 2.22), (0.0, 2.76)):
        length = rng.uniform(5.6, 6.3)
        add_cylinder(bm, (rng.uniform(-0.15, 0.15), y, z), 0.31, length, segments=8, rot=(0, math.pi / 2, 0))
    for x in (-2.4, -1.4):
        for y in (-0.95, 0.95):
            wheel(bm, x, y, 0.48)
    for y in (-0.7, 0.7):
        add_box(bm, (1.4, y, 0.7), (0.4, 0.4, 0.5))


def canoe_car(bm):
    add_box(bm, (0, 0, 0.8), (4.0, 1.9, 0.65), bevel=0.2)
    solid(bm, [(-1.75, -0.88, 1.1), (0.85, -0.88, 1.1), (0.85, 0.88, 1.1), (-1.75, 0.88, 1.1)],
          [(-1.65, -0.76, 1.9), (0.3, -0.76, 1.9), (0.3, 0.76, 1.9), (-1.65, 0.76, 1.9)])
    for x in (-1.2, 0.0):
        add_box(bm, (x, 0, 2.0), (0.4, 1.7, 0.2))
    hull = [(-2.2, 0.0), (-1.1, -0.42), (1.1, -0.42), (2.2, 0.0), (1.1, 0.42), (-1.1, 0.42)]
    solid(bm, [(x - 0.5, y, 2.05) for x, y in hull], [(x * 0.9 - 0.5, y * 0.55, 2.5) for x, y in hull])
    for x in (-1.3, 1.3):
        for y in (-0.85, 0.85):
            wheel(bm, x, y, 0.42)
    for y in (-0.62, 0.62):
        add_box(bm, (2.02, y, 0.85), (0.1, 0.4, 0.2))
        add_box(bm, (0.7, y * 1.75, 1.35), (0.16, 0.25, 0.3))


def river_boat(bm):
    hull = [(-3.6, -1.2), (1.8, -1.3), (3.3, -0.7), (4.0, 0.0), (3.3, 0.7), (1.8, 1.3), (-3.6, 1.2)]
    solid(bm, [(x * 0.93, y * 0.7, 0.0) for x, y in hull], [(x, y, 0.6) for x, y in hull])
    for (x0, y0), (x1, y1) in zip(hull, hull[1:] + hull[:1]):
        add_strut(bm, (x0, y0, 0.72), (x1, y1, 0.72), thickness=0.2)
    add_box(bm, (-0.6, 0, 1.05), (3.6, 1.7, 0.95), bevel=0.12)
    for x in (-1.9, -1.1, -0.3, 0.5):
        for y in (-0.88, 0.88):
            add_box(bm, (x, y, 1.15), (0.5, 0.12, 0.45))
    add_box(bm, (-0.7, 0, 1.6), (4.1, 2.0, 0.16), bevel=0.05)
    add_box(bm, (0.5, 0, 1.9), (1.1, 1.2, 0.5), bevel=0.14)  # wheelhouse
    add_cylinder(bm, (-1.7, 0, 1.95), 0.28, 0.65, segments=8)
    for x in (2.3, 3.0):
        add_box(bm, (x, 0, 0.75), (0.4, 1.0, 0.3))


def build():
    rng.seed(SEED)
    sector = Sector("FI")
    terrain, water = sector.part("Terrain_FI_Hills"), sector.part("Water_FI_Channel")
    forest, houses = sector.part("Terrain_FI_Forest"), sector.part("Struct_FI_Campus")
    build_terrain(terrain, water)
    build_road_and_bridge(sector.part("Terrain_FI_Road"), sector.part("Util_FI_Bridge"))

    layout = Layout([(ROAD, ROAD_HALF + 1.5), (RIVER, RIVER_HALF + 1.2)], blocked=is_water)

    hall = layout.reserve(Plot(-14.5, 6.6, 18.0, 8.6), "city hall")
    stamp(sector.part("Landmark_FI_CityHall"), city_hall, hall.x, hall.y + 0.3, 0.0, G)
    church = layout.reserve(Plot(-19.5, -20.0, 15.4, 10.4, 0.18), "orthodox church")
    stamp(sector.part("Landmark_FI_Church"), orthodox_church, church.x, church.y, church.angle, ground(church.x, church.y))
    for x, y, w, d, h, a in ((21.5, 6.0, 12.0, 5.2, 7.0, 0.0), (22.6, 14.4, 7.6, 4.4, 9.4, 0.0), (23.0, -14.5, 10.0, 5.0, 5.2, -0.15)):
        plot = layout.reserve(Plot(x, y, w + 0.8, d + 2.6, a), "campus block")
        stamp(houses, lambda bm: campus_block(bm, w, d, h), plot.x, plot.y, plot.angle, G)
    for x, y in ((-4.6, 3.6), (-4.2, -12.0), (-9.4, -11.6)):
        if layout.take(Plot(x, y, 3.2, 3.2), 0.1):
            stamp(houses, kiosk, x, y, 0.0, ground(x, y))

    # Saunas with jetties along the shores
    docks = 0
    for _ in range(900):
        if docks >= 9:
            break
        x, y = rng.uniform(-30, 32), rng.uniform(-32, 32)
        if is_water(x, y) or ground(x, y) > 3.0:
            continue
        for k in range(16):
            a = k * math.tau / 16
            if is_water(x + math.cos(a) * 4.2, y + math.sin(a) * 4.2):
                break
        else:
            continue
        plot = Plot(x, y, 5.6, 4.4, a + math.pi / 2)
        if layout.take(plot, 0.6):
            stamp(houses, sauna, x - math.cos(a) * 0.4, y - math.sin(a) * 0.4, plot.angle, ground(x, y) - 0.1)
            reach = next((r for r in (2.6, 3.0, 3.4, 3.8, 4.2) if is_water(x + math.cos(a) * r, y + math.sin(a) * r)), 4.2)
            start = (x + math.cos(a) * (reach - 0.3), y + math.sin(a) * (reach - 0.3))
            # Jetties stay out of the shipping lane in the middle of the river.
            if all(RIVER.distance(start[0] + math.cos(a) * r, start[1] + math.sin(a) * r) > 3.6 for r in (0.0, 2.5, 5.0)):
                stamp(houses, lambda bm: jetty(bm, docks % 2 == 0, 4.6), start[0], start[1], a, WATER_Z)
            docks += 1

    # Wooden town houses, aligned with the nearest stretch of road
    built = 0
    for _ in range(20000):
        if built >= 30:
            break
        x, y = rng.uniform(-33, 33), rng.uniform(-33, 31)
        if ground(x, y) > 5.5:
            continue
        s = ROAD.locate(x, y)[1]
        t = ROAD.tangent(s)
        angle = math.atan2(t.y, t.x) + rng.choice((0.0, 0.0, math.pi / 2, math.pi)) + rng.uniform(-0.1, 0.1)
        w, d = rng.uniform(3.2, 5.4), rng.uniform(2.8, 3.6)
        plot = Plot(x, y, w + 0.8, d + 1.9, angle)
        if max(ground(*c) for c in plot.corners()) - min(ground(*c) for c in plot.corners()) > 2.3:
            continue
        if layout.take(plot, 0.2):
            style = rng.choice(("plain", "porch", "porch", "tall"))
            base = min(ground(*c) for c in plot.corners())
            stamp(houses, lambda bm: wooden_house(bm, w, d, style), x, y, angle, base)
            built += 1

    birches = layout.scatter(rng, 30, 2.2, lambda x, y, a: tree(forest, rng, x, y, ground(x, y) - 0.15,
                                                               rng.choice(("round", "poplar"))),
                             lambda x, y: ground(x, y) < 2.2, 0.2)
    rocks = layout.scatter(rng, 16, 2.0, lambda x, y, a: rock(forest, x, y, ground(x, y) - 0.2),
                           lambda x, y: any(is_water(x + dx, y + dy) for dx, dy in ((2.8, 0), (-2.8, 0), (0, 2.8), (0, -2.8))), 0.0, tries=20000)
    spruces = layout.scatter(rng, 150, 1.7, lambda x, y, a: spruce(forest, x, y, ground(x, y) - 0.25),
                             lambda x, y: ground(x, y) > 1.75 or abs(x) > 29 or abs(y) > 27, 0.0, tries=12000)

    # Traffic keeps to the right: eastbound on the southern lane, westbound on the northern one.
    east = ROAD.offset(-1.75)
    west = Path(list(reversed(ROAD.offset(1.75).points)))
    crown = lambda point: road_height(ROAD.at(ROAD.locate(point.x, point.y)[1]).x)
    deck = lambda path: (lambda s: crown(path.at(s)) + 0.22)
    run = east.length - 14.0
    sector.vehicle("Anim_FI_Truck", truck_cab, follow(east, 10.0, run, 1.2, deck(east)))
    sector.vehicle("Anim_FI_Trailer", truck_trailer, follow(east, 3.6, run, 1.9, deck(east)))
    sector.vehicle("Anim_FI_Car", canoe_car, follow(west, 5.0, west.length - 10.0, 1.3, deck(west)))
    sector.vehicle("Anim_FI_Boat", river_boat, follow(RIVER, 8.0, RIVER.length - 16.0, 2.8, WATER_Z + 0.02))

    print(f"[FI] houses {built}, saunas {docks}, birches {birches}, rocks {rocks}, spruces {spruces}")
    note("NOTE_05 // FI: Terrain heights come from height_at(); the road and river are keep-out corridors")
    return sector.finish("Callout_ARCH_BRIDGE", ((SPAN[0] + SPAN[1]) / 2, -4.0, 6.0), (18.0, 10.0, 11.0))
