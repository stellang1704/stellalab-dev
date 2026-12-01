"""
Sector_FR — a stylised Saint-Etienne ("Truss Canopy & Courtyard Occlusion").

La Platine's open steel canopy, the observatory mast, courtyard blocks, the arms factory, a mine
headframe, two slag heaps and two articulated trams on a double track. The tram line is a keep-out
corridor. Run through build_spatial_dioramas.py.
"""

import math
import random

from diorama_kit import (
    EDGE, Layout, Path, Plot, Sector, add_box, add_cone, add_cylinder, add_pitched_prism, add_strut, catmull,
    follow, gable_roof, note, pointed_window, solid, stamp, tree, wheel,
)

SEED = 1856  # Saint-Etienne became the seat of the Loire prefecture
rng = random.Random(SEED)

G = 0.6                # street level
TRACK = 1.8            # half distance between the two track centres
CORRIDOR = 4.9
RAIL_TOP = G + 0.12
LINE = Path(catmull([(-62, -23), (-46, -21.5), (-31, -18.5), (-17, -12.5), (-3, -10.5), (11, -11.5), (21, -6.5),
                     (25.5, 5), (27, 19), (29.5, 34), (32, 48), (34, 62)], False))
HEAPS = ((13.0, 25.0, 8.0, 13.0), (-27.5, 27.5, 6.6, 9.5))  # x, y, radius, height
STOPS = ((-6.0, -11.0, 1), (26.0, 10.0, -1))      # x, y, side of the line


def build_ground(terrain, track, poles):
    add_box(terrain, (0, 0, G / 2), (EDGE * 2, EDGE * 2, G))
    for side in (-1, 1):
        centre = LINE.offset(side * TRACK)
        for rail in (-0.72, 0.72):
            n = int(centre.length / 2.6)
            for i in range(n):
                a = centre.at(centre.length * i / n) + centre.normal(centre.length * i / n) * rail
                b = centre.at(centre.length * (i + 1) / n) + centre.normal(centre.length * (i + 1) / n) * rail
                if max(abs(a.x), abs(a.y), abs(b.x), abs(b.y)) <= EDGE:
                    # Level boxes, so that the rail head is exactly RAIL_TOP high.
                    add_box(track, ((a.x + b.x) / 2, (a.y + b.y) / 2, RAIL_TOP - 0.1),
                            (math.hypot(b.x - a.x, b.y - a.y) + 0.06, 0.22, 0.2), rot_z=math.atan2(b.y - a.y, b.x - a.x))
    # Catenary masts alternate sides and carry a wire arm above the pantographs
    s, side = 6.0, 1
    while s < LINE.length:
        p, n = LINE.at(s), LINE.normal(s)
        foot = p + n * side * 4.35
        clear = all(math.hypot(foot.x - x, foot.y - y) > 7.5 for x, y, _ in STOPS)
        if clear and max(abs(foot.x), abs(foot.y)) < EDGE - 0.5:
            add_box(poles, (foot.x, foot.y, G + 3.2), (0.4, 0.4, 6.4))
            end = p - n * side * 2.4
            add_strut(poles, (foot.x, foot.y, G + 5.9), (end.x, end.y, G + 5.9), thickness=0.4)
        s += 11.0
        side = -side


def slag_heap(bm, x, y, r, h):
    """A mine tip: stacked, slightly offset frusta."""
    layers = 6
    for i in range(layers):
        r0 = r * (1 - i / layers) + 0.5
        r1 = r * (1 - (i + 1) / layers) + 0.5
        jx, jy = rng.uniform(-0.25, 0.25), rng.uniform(-0.25, 0.25)
        add_cone(bm, (x + jx, y + jy, G + (i + 0.5) * h / layers), r0, r1 * 1.04, h / layers + 0.05, segments=14,
                 rot=(0, 0, rng.uniform(0, 0.4)))


# ---------------------------------------------------------------------------
# Buildings
# ---------------------------------------------------------------------------

def facade(bm, length, h, floors, offset, along_x, spacing=2.1, size=(0.8, 1.25)):
    """A window grid on a wall that runs along X (or Y), centred on the origin of that axis."""
    columns = max(1, int(length / spacing))
    for level in range(floors):
        z = level * h / floors + h / floors * 0.55
        for i in range(columns):
            u = (length - 0.7) * ((i + 0.5) / columns - 0.5)
            if along_x:
                add_box(bm, (u, offset, z), (size[0], 0.24, size[1]))
            else:
                add_box(bm, (offset, u, z), (0.24, size[0], size[1]))


def courtyard_block(bm, w, d, floors, passage):
    """Four wings around a courtyard, with an entry gap in the south wing."""
    wing, h = 3.0, floors * 2.35
    roof = 1.5
    wings = [("x", 0.0, d / 2 - wing / 2, w), ("y", -w / 2 + wing / 2, 0.0, d - 2 * wing),
             ("y", w / 2 - wing / 2, 0.0, d - 2 * wing)]
    if passage:
        part = (w - 2.6) / 2
        wings += [("x", -(1.3 + part / 2), -d / 2 + wing / 2, part), ("x", 1.3 + part / 2, -d / 2 + wing / 2, part)]
    else:
        wings.append(("x", 0.0, -d / 2 + wing / 2, w))
    for axis, x, y, length in wings:
        along_x = axis == "x"
        add_box(bm, (x, y, h / 2), (length, wing, h) if along_x else (wing, length + 0.1, h))
        if along_x:
            gable_roof(bm, length, wing + 0.35, h, roof, ridge_along_x=True, x=x, y=y)
        else:
            gable_roof(bm, wing + 0.35, length + 0.1, h, roof, x=x, y=y)
        outward = math.copysign(1.0, y if along_x else x)
        for face, spacing in ((outward, 2.1), (-outward, 3.0)):
            columns = max(1, int(length / spacing))
            for level in range(floors):
                z = level * 2.35 + 1.3
                for i in range(columns):
                    u = (length - 0.7) * ((i + 0.5) / columns - 0.5)
                    if along_x:
                        add_box(bm, (x + u, y + face * wing / 2, z), (0.75, 0.24, 1.2))
                    else:
                        add_box(bm, (x + face * wing / 2, y + u, z), (0.24, 0.75, 1.2))
        for i in range(max(1, int(length / 4.2))):
            u = length * ((i + 0.5) / max(1, int(length / 4.2)) - 0.5) + rng.uniform(-0.5, 0.5)
            add_box(bm, (x + (u if along_x else 0.4), y + (0.4 if along_x else u), h + roof * 0.75), (0.55, 0.55, 1.4))


def town_house(bm, w, d, floors, flat):
    h = floors * 2.35
    add_box(bm, (0, 0, h / 2), (w, d, h))
    if flat:
        add_box(bm, (0, 0, h + 0.2), (w + 0.4, d + 0.4, 0.45))
        add_box(bm, (rng.uniform(-0.2, 0.2) * w, 0, h + 0.9), (w * 0.35, d * 0.4, 1.1))
    else:
        gable_roof(bm, w + 0.4, d + 0.4, h, d * 0.3, ridge_along_x=True)
        add_box(bm, (w * 0.28, d * 0.1, h + d * 0.25), (0.55, 0.55, 1.4))
    for face in (-1, 1):
        facade(bm, w, h, floors, face * d / 2, True)
    facade(bm, d, h, floors, w / 2, False, spacing=3.0)
    add_box(bm, (rng.uniform(-0.25, 0.25) * w, -d / 2, 1.05), (1.0, 0.36, 2.1))


def platine(bm):
    """La Platine: an open grid of steel columns and trusses carrying a checkerboard of roof panels."""
    w, d, h, depth = 26.0, 10.0, 6.4, 1.5
    nx, ny = 8, 3
    xs = [-w / 2 + w * i / nx for i in range(nx + 1)]
    ys = [-d / 2 + d * j / ny for j in range(ny + 1)]
    for i in range(0, nx + 1, 2):
        for j in (0, ny):
            add_box(bm, (xs[i], ys[j], h / 2), (0.55, 0.55, h))
    for y in ys:
        for z in (h, h + depth):
            add_box(bm, (0, y, z), (w + 0.4, 0.4, 0.4))
        for i in range(nx):
            lo, hi = (h, h + depth) if i % 2 == 0 else (h + depth, h)
            add_strut(bm, (xs[i], y, lo), (xs[i + 1], y, hi), thickness=0.4)
    for x in xs:
        for z in (h, h + depth):
            add_box(bm, (x, 0, z), (0.4, d + 0.4, 0.4))
        for j in range(ny + 1):
            add_box(bm, (x, ys[j], h + depth / 2), (0.4, 0.4, depth))
    for i in range(nx):
        for j in range(ny):
            if (i + j) % 2 == 0:
                add_box(bm, ((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2, h + depth + 0.3),
                        (w / nx - 0.25, d / ny - 0.25, 0.4))
    for x, y, bw, bd, bh in ((-7.8, 0.6, 6.0, 4.4, 3.4), (0.8, -0.8, 4.6, 3.6, 2.6), (8.0, 0.4, 5.4, 5.0, 4.2)):
        add_box(bm, (x, y, bh / 2), (bw, bd, bh), bevel=0.25)
        facade_y = y - bd / 2
        for k in range(int(bw / 1.4)):
            add_box(bm, (x - bw / 2 + 0.8 + k * 1.4, facade_y, bh * 0.45), (0.7, 0.24, bh * 0.55))


def observatory(bm):
    """The observatory mast of the Cite du Design."""
    add_cylinder(bm, (0, 0, 1.2), 2.6, 2.4, segments=12)
    add_cone(bm, (0, 0, 13.0), 1.55, 0.95, 21.5, segments=10)
    for k in range(3):
        a = k * math.tau / 3
        add_strut(bm, (2.9 * math.cos(a), 2.9 * math.sin(a), 0.2), (0.9 * math.cos(a), 0.9 * math.sin(a), 17.0), thickness=0.45)
    for z, r in ((17.0, 2.0), (23.8, 3.1)):
        add_cylinder(bm, (0, 0, z), r, 0.45, segments=12)
        for k in range(10):
            a = k * math.tau / 10
            add_box(bm, ((r - 0.25) * math.cos(a), (r - 0.25) * math.sin(a), z + 0.6), (0.4, 0.4, 1.0), rot_z=a)
    add_cylinder(bm, (0, 0, 25.3), 2.3, 2.6, segments=12)
    add_cylinder(bm, (0, 0, 26.8), 2.9, 0.45, segments=12)
    add_cone(bm, (0, 0, 27.8), 2.2, 0.6, 1.6, segments=12)
    add_cylinder(bm, (0, 0, 30.2), 0.22, 3.4, segments=6)


def arms_factory(bm):
    """The Manufacture d'armes: a long brick front and two wings around an open court."""
    def wing(x, y, w, d, floors, along_x):
        h = floors * 2.5
        add_box(bm, (x, y, h / 2), (w, d, h))
        if along_x:
            gable_roof(bm, w + 0.3, d + 0.4, h, 1.7, ridge_along_x=True, x=x, y=y)
        else:
            gable_roof(bm, w + 0.4, d + 0.3, h, 1.7, x=x, y=y)
        for face in (-1, 1):
            n = int((w if along_x else d) / 1.9)
            for level in range(floors):
                z = level * 2.5 + 1.35
                for i in range(n):
                    u = ((w if along_x else d) - 0.8) * ((i + 0.5) / n - 0.5)
                    if along_x:
                        add_box(bm, (x + u, y + face * d / 2, z), (0.7, 0.24, 1.35))
                    else:
                        add_box(bm, (x + face * w / 2, y + u, z), (0.24, 0.7, 1.35))

    wing(0, 3.4, 22.0, 3.6, 3, True)
    for sx in (-1, 1):
        wing(sx * 9.4, -1.8, 3.2, 6.8, 2, False)
    add_box(bm, (0, 3.0, 4.6), (5.0, 4.8, 9.2))
    add_pitched_prism(bm, 0, 3.0, 9.2, 5.4, 5.2, 2.2)
    add_cylinder(bm, (0, 0.55, 7.8), 0.85, 0.28, segments=14, rot=(math.pi / 2, 0, 0))
    for x in (-1.4, 0.0, 1.4):
        pointed_window(bm, x, 0.6, 0.2, 0.9, 2.2)
        add_box(bm, (x, 0.6, 5.0), (0.8, 0.3, 1.5))


def headframe(bm):
    """Puits Couriot: the lattice headframe with its winding wheels and back stays."""
    top, base, crown = 17.0, 3.4, 1.5
    legs = [(sx, sy) for sx in (-1, 1) for sy in (-1, 1)]
    point = lambda sx, sy, z: (sx * (base + (crown - base) * z / top), sy * (base * 0.7 + (crown - base * 0.7) * z / top), z)
    for sx, sy in legs:
        add_strut(bm, point(sx, sy, 0), point(sx, sy, top), thickness=0.55)
    levels = [top * k / 4 for k in range(5)]
    for z0, z1 in zip(levels, levels[1:]):
        for sy in (-1, 1):
            add_strut(bm, point(-1, sy, z1), point(1, sy, z1), thickness=0.4)
            add_strut(bm, point(-1, sy, z0), point(1, sy, z1), thickness=0.4)
        for sx in (-1, 1):
            add_strut(bm, point(sx, -1, z1), point(sx, 1, z1), thickness=0.4)
            add_strut(bm, point(sx, 1, z0), point(sx, -1, z1), thickness=0.4)
    add_box(bm, (0, 0, top + 0.2), (4.2, 3.8, 0.45))
    for y in (-1.0, 1.0):
        add_cylinder(bm, (0.3, y, top + 2.3), 1.9, 0.42, segments=18, rot=(math.pi / 2, 0, 0))
        add_cylinder(bm, (0.3, y, top + 2.3), 0.55, 0.7, segments=8, rot=(math.pi / 2, 0, 0))
        add_box(bm, (0.3, y, top + 1.0), (0.8, 0.4, 1.6))
        add_strut(bm, (-9.2, y, 0.0), (-0.4, y, top), thickness=0.55)  # back stay to the winding house
    add_box(bm, (-10.6, 0, 2.6), (5.0, 5.4, 5.2))
    gable_roof(bm, 5.4, 5.8, 5.2, 1.8, x=-10.6)
    for y in (-1.4, 1.4):
        pointed_window(bm, -13.1, y, 1.0, 1.0, 2.6, along_x=False)
    for x in (-12.0, -9.6):
        pointed_window(bm, x, -2.7, 1.0, 1.0, 2.6)


def chimney(bm):
    add_box(bm, (0, 0, 1.0), (2.6, 2.6, 2.0))
    add_cone(bm, (0, 0, 11.0), 1.15, 0.7, 18.0, segments=12)
    for z, r in ((18.2, 0.95), (19.9, 1.0)):
        add_cylinder(bm, (0, 0, z), r, 0.45, segments=12)


def cathedral(bm):
    add_box(bm, (0.8, 0, 3.6), (9.6, 4.6, 7.2))
    gable_roof(bm, 9.6, 5.0, 7.2, 2.8, ridge_along_x=True, x=0.8)
    add_box(bm, (2.4, 0, 3.6), (3.4, 8.0, 7.2))
    gable_roof(bm, 3.8, 8.0, 7.2, 2.4, x=2.4)
    add_cylinder(bm, (5.6, 0, 3.3), 2.3, 6.6, segments=10)
    add_cone(bm, (5.6, 0, 7.8), 2.55, 0.1, 2.4, segments=10)
    add_box(bm, (-5.3, 0, 6.2), (3.2, 3.6, 12.4))
    add_box(bm, (-5.3, 0, 12.4), (3.7, 4.1, 0.45))
    add_cone(bm, (-5.3, 0, 15.8), 2.2, 0.08, 6.4, segments=4, rot=(0, 0, math.pi / 4))
    for face in (-1, 1):
        for x in (-2.6, -0.8, 0.6, 4.4):
            pointed_window(bm, x, face * 2.3, 1.8, 0.65, 2.6)
        pointed_window(bm, 2.4, face * 4.0, 2.0, 1.2, 3.0)
        pointed_window(bm, -5.3, face * 1.8, 8.4, 0.9, 2.2)
    pointed_window(bm, -6.9, 0, 0.2, 1.4, 2.6, along_x=False)


def tram_stop(bm):
    add_box(bm, (0, 0, 0.16), (7.0, 1.7, 0.32))
    for x in (-2.2, 2.2):
        add_box(bm, (x, 0.45, 1.5), (0.4, 0.4, 2.7))
    add_box(bm, (0, 0.2, 2.95), (5.6, 1.6, 0.4), bevel=0.08)
    add_box(bm, (0, 0.55, 1.3), (4.3, 0.4, 1.4))


def bench(bm):
    add_box(bm, (0, 0, 0.3), (1.8, 0.6, 0.6))
    add_box(bm, (0, 0.28, 0.8), (1.8, 0.4, 0.5))


# ---------------------------------------------------------------------------
# Trams (forward +X, wheels touching z = 0)
# ---------------------------------------------------------------------------

def tram_body(bm, nose, pantograph):
    """One 4.6 m module. `nose` is +1 or -1 for a streamlined end, 0 for the middle module."""
    half, length = 1.15, 4.6
    # The straight part of the shell stops short of a streamlined end.
    x0 = -length / 2 + (1.0 if nose < 0 else 0.0)
    x1 = length / 2 - (1.0 if nose > 0 else 0.0)
    cx, span = (x0 + x1) / 2, x1 - x0
    add_box(bm, (cx, 0, 1.05), (span, half * 2, 1.15), bevel=0.14)
    add_box(bm, (cx, 0, 2.15), (span - 0.1, half * 2 - 0.26, 1.1))
    add_box(bm, (cx, 0, 2.92), (span, half * 2, 0.45), bevel=0.14)
    for i in range(int(span / 1.1) + 1):
        x = x0 + 0.15 + i * (span - 0.3) / int(span / 1.1)
        for y in (-half + 0.07, half - 0.07):
            add_box(bm, (x, y, 2.15), (0.24, 0.16, 1.1))
    for y in (-half - 0.03, half + 0.03):  # doors on both sides
        add_box(bm, (cx, y, 1.6), (1.25, 0.14, 2.1), bevel=0.04)
        add_box(bm, (cx, y * 1.07, 1.6), (0.1, 0.08, 1.9))
    if nose:
        tip = nose * length / 2
        back = tip - nose * 1.0
        solid(bm, [(back, -half, 0.48), (tip, -0.7, 0.6), (tip, 0.7, 0.6), (back, half, 0.48)],
              [(back, -half, 3.12), (tip - nose * 0.75, -0.6, 2.9), (tip - nose * 0.75, 0.6, 2.9), (back, half, 3.12)])
        add_box(bm, (tip - nose * 0.06, 0, 0.78), (0.2, 1.2, 0.3))
        for y in (-0.5, 0.5):
            add_box(bm, (tip - nose * 0.05, y, 1.12), (0.14, 0.4, 0.2))
    else:
        for x in (-length / 2 - 0.12, length / 2 + 0.12):
            add_box(bm, (x, 0, 1.85), (0.3, 1.5, 2.2))  # articulation bellows
    add_box(bm, (cx - 0.6, 0, 3.32), (1.4, 1.5, 0.35), bevel=0.1)
    for x in (cx - 1.0, cx + 0.9):
        for y in (-0.72, 0.72):
            wheel(bm, x, y, 0.36, width=0.2)
        add_box(bm, (x, 0, 0.42), (0.95, 1.2, 0.3))
    if pantograph:
        add_strut(bm, (cx + 0.2, 0, 3.15), (cx + 1.2, 0, 4.05), thickness=0.16)
        add_strut(bm, (cx + 1.2, 0, 4.05), (cx + 0.3, 0, 4.9), thickness=0.16)
        add_box(bm, (cx + 0.3, 0, 4.95), (0.4, 1.6, 0.16))


def build():
    rng.seed(SEED)
    sector = Sector("FR")
    terrain = sector.part("Terrain_FR")
    build_ground(terrain, sector.part("Terrain_FR_Track"), sector.part("Util_FR_Catenary"))
    heaps, blocks = sector.part("Terrain_FR_Terrils"), sector.part("Struct_FR_Blocks")
    greens = sector.part("Terrain_FR_Trees")

    layout = Layout([(LINE, CORRIDOR)])
    for x, y, r, h in HEAPS:
        layout.reserve(Plot(x, y, r * 2 + 1, r * 2 + 1), "slag heap")
        slag_heap(heaps, x, y, r, h)

    hall = layout.reserve(Plot(-9.0, 4.6, 27.0, 10.8, 0.13), "La Platine")
    stamp(sector.part("Landmark_FR_Platine"), platine, hall.x, hall.y, hall.angle, G)
    mast = layout.reserve(Plot(-29.5, 8.0, 6.4, 6.4), "observatory")
    stamp(sector.part("Util_FR_Observatoire"), observatory, mast.x, mast.y, 0.0, G)
    works = layout.reserve(Plot(-8.0, 19.0, 23.0, 11.4), "arms factory")
    stamp(sector.part("Landmark_FR_Manufacture"), arms_factory, works.x, works.y, 0.0, G)
    pit = layout.reserve(Plot(23.0, -26.5, 20.5, 8.4, 0.12), "headframe")
    c, s = math.cos(pit.angle), math.sin(pit.angle)
    stamp(sector.part("Util_FR_Headframe"), headframe, pit.x + 3.8 * c, pit.y + 3.8 * s, pit.angle, G)
    stack = layout.reserve(Plot(8.6, -29.0, 3.4, 3.4), "chimney")
    stamp(sector.part("Util_FR_Headframe"), chimney, stack.x, stack.y, 0.0, G)
    church = layout.reserve(Plot(11.4, 6.4, 15.8, 9.0, 1.43), "cathedral")
    stamp(sector.part("Landmark_FR_Cathedral"), cathedral, church.x, church.y, church.angle, G)

    # Stops beside the tracks, shelters facing away from the rails
    for x, y, side in STOPS:
        s_at = LINE.locate(x, y)[1]
        p, n, t = LINE.at(s_at), LINE.normal(s_at), LINE.tangent(s_at)
        spot = p + n * side * (TRACK + 2.25)
        angle = math.atan2(t.y, t.x) + (0.0 if side > 0 else math.pi)
        stamp(blocks, tram_stop, spot.x, spot.y, angle, G)
        layout.plots.append(Plot(spot.x, spot.y, 7.4, 2.2, angle))

    # Courtyard blocks fill the largest free lots first, then town houses take the gaps
    made = 0
    for _ in range(30000):
        if made >= 8:
            break
        x, y = rng.uniform(-30, 32), rng.uniform(-30, 30)
        s_at = LINE.locate(x, y)[1]
        t = LINE.tangent(s_at)
        angle = math.atan2(t.y, t.x) % (math.pi / 2) + rng.uniform(-0.08, 0.08) if y < -2 else rng.uniform(-0.18, 0.18)
        w, d = rng.uniform(8.6, 12.5), rng.uniform(8.4, 10.5)
        plot = Plot(x, y, w + 0.5, d + 0.5, angle)
        if layout.take(plot, 0.25):
            floors, passage = rng.choice((3, 3, 4, 4, 5)), rng.random() < 0.6
            if x + y < -34:
                floors = 3  # the default camera looks from the south-west
            stamp(blocks, lambda bm: courtyard_block(bm, w, d, floors, passage), x, y, angle, G)
            tree(greens, rng, x, y, G, "round")
            made += 1
    houses = 0
    for _ in range(30000):
        if houses >= 44:
            break
        x, y = rng.uniform(-33, 34), rng.uniform(-33, 34)
        s_at = LINE.locate(x, y)[1]
        t = LINE.tangent(s_at)
        angle = math.atan2(t.y, t.x) + rng.choice((0.0, math.pi / 2)) + rng.uniform(-0.1, 0.1)
        w, d = rng.uniform(3.2, 6.2), rng.uniform(3.0, 4.4)
        if layout.take(Plot(x, y, w + 0.4, d + 0.4, angle), 0.2):
            floors, flat = rng.choice((2, 2, 3, 4)), rng.random() < 0.4
            stamp(blocks, lambda bm: town_house(bm, w, d, floors, flat), x, y, angle, G)
            houses += 1

    benches = layout.scatter(rng, 8, 2.0, lambda x, y, a: stamp(blocks, bench, x, y, a, G),
                             lambda x, y: LINE.distance(x, y) < 8.5, 0.1)
    trees = layout.scatter(rng, 55, 2.0, lambda x, y, a: tree(greens, rng, x, y, G, rng.choice(("round", "round", "poplar"))),
                           lambda x, y: True, 0.1, tries=20000)

    # Two three-module trams pass each other, each on its own track (traffic keeps to the right).
    # Both start and end outside the plinth, so the loop restarts unseen.
    for letter, side in (("A", -1), ("B", 1)):
        track = LINE.offset(side * TRACK)
        if side > 0:
            track = Path(list(reversed(track.points)))
        run = track.length - 28.0
        for index, (nose, offset) in enumerate(((1, 10.6), (0, 5.3), (-1, 0.0))):
            sector.vehicle(f"Anim_FR_Tram{letter}{index + 1}", lambda bm: tram_body(bm, nose, nose == 0),
                           follow(track, 4.0 + offset, run, 1.0, RAIL_TOP + 0.02))

    print(f"[FR] courtyard blocks {made}, houses {houses}, benches {benches}, trees {trees}")
    note("NOTE_06 // FR: Anim_FR_TramA/B run the double track; keep buildings and masts outside it")
    return sector.finish("Callout_LA_PLATINE", (hall.x, hall.y, G + 4.4), (29.0, 14.0, 9.0))
