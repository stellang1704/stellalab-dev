"""
Sector_BE — a stylised Leuven ("Oblique Stepped Gables & Belfry Spire").

The bus loop and the river are laid out first as keep-out corridors and the buildings are placed
around them. Run through build_spatial_dioramas.py.
"""

import math
import random

from mathutils import Vector

from diorama_kit import (
    EDGE, Layout, Path, Plot, Sector, add_box, add_cone, add_cylinder, add_pitched_prism, add_strut, catmull,
    follow, gable_roof, note, pointed_window, slab, solid, stamp, tree, turret, wheel,
)

SEED = 1425  # the year the University of Leuven was founded
rng = random.Random(SEED)

G = 0.8              # street level; the river runs in a channel below it
ROAD_HALF = 2.8
WALK = 0.9           # pavement width
RIVER_HALF = 3.0
WATER_Z = 0.14

ROAD_POINTS = [(-14, -17), (2, -20), (18, -17), (22.5, -4), (21, 9), (14, 18), (2, 19.5), (-11, 17.5), (-20.5, 8.5), (-21.5, -6)]
RIVER_POINTS = [(-52, -4), (-42, -6.5), (-33, -10), (-27.5, -15.5), (-22.5, -22), (-15.5, -28.5), (-12, -35), (-10, -43), (-9, -52)]


# ---------------------------------------------------------------------------
# Curves and footprints
# ---------------------------------------------------------------------------





ROAD = Path(catmull(ROAD_POINTS, True), True)
RIVER = Path(catmull(RIVER_POINTS, False), False)


def inside_loop(x, y):
    odd = False
    for a, b in zip(ROAD.points, ROAD.points[1:]):
        if (a.y > y) != (b.y > y) and x < a.x + (y - a.y) / (b.y - a.y) * (b.x - a.x):
            odd = not odd
    return odd


def river_side(x, y):
    """+1 on the town side of the river, -1 in the south-west corner."""
    best, side = 1e9, 1
    for a, b in zip(RIVER.points, RIVER.points[1:]):
        mid = (a + b) * 0.5
        d = math.hypot(x - mid.x, y - mid.y)
        if d < best:
            best = d
            side = 1 if (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) > 0 else -1
    return side










# ---------------------------------------------------------------------------
# Mesh helpers
# ---------------------------------------------------------------------------













# ---------------------------------------------------------------------------
# Houses
# ---------------------------------------------------------------------------

def house(bm, w, d, h, style, floors, blind_left, blind_right, shop):
    """Local frame: front wall at y = -d/2, ground at z = 0."""
    add_box(bm, (0, 0, h / 2), (w, d, h))
    roof = min(4.2, w * rng.uniform(0.45, 0.68))
    front, back = -d / 2, d / 2

    if style == "eaves":
        gable_roof(bm, w + 0.2, d + 0.2, h, roof * 0.85, ridge_along_x=True)
        for i in range(rng.choice((1, 2))):
            dx = 0.0 if w < 4.6 else (-1) ** i * w * 0.22
            add_box(bm, (dx, front + d * 0.22, h + roof * 0.42), (1.1, 1.2, 1.0))
            add_pitched_prism(bm, dx, front + d * 0.22, h + roof * 0.42 + 0.5, 1.35, 1.35, 0.6)
    elif style == "flat":
        for sx, sy, bw, bd in ((0, front + 0.2, w, 0.4), (0, back - 0.2, w, 0.4), (-w / 2 + 0.2, 0, 0.4, d), (w / 2 - 0.2, 0, 0.4, d)):
            add_box(bm, (sx, sy, h + 0.35), (bw, bd, 0.7))
        add_box(bm, (rng.uniform(-0.2, 0.2) * w, d * 0.15, h + 0.8), (w * 0.35, d * 0.3, 1.6))
    else:
        gable_roof(bm, w, d - 0.3, h, roof)
        if style == "step":
            steps = rng.choice((4, 5))
            for y in (front + 0.2, back - 0.2):
                for i in range(steps):
                    width = w * (1.0 - i / steps * 0.84)
                    add_box(bm, (0, y, h + (i + 0.5) * roof / steps + 0.1), (width, 0.45, roof / steps + 0.2))
            add_box(bm, (0, front + 0.2, h + roof + 0.45), (0.45, 0.45, 0.6))
        elif style == "bell":
            profile = (1.0, 0.86, 0.62, 0.46, 0.42, 0.54)
            for i, share in enumerate(profile):
                add_box(bm, (0, front + 0.2, h + (i + 0.5) * roof / 5), (w * share, 0.45, roof / 5 + 0.02))
            add_cylinder(bm, (0, front + 0.2, h + roof * 1.3), w * 0.14, 0.42, segments=10, rot=(math.pi / 2, 0, 0))

    # Chimneys
    for i in range(rng.choice((1, 1, 2))):
        cx = (-1) ** i * w * 0.18 if style != "eaves" else (-1) ** i * w * 0.34
        cy = d * rng.uniform(0.08, 0.3)
        # Height of the roof under the chimney, so that it always grows out of it.
        if style == "flat":
            surface = 0.0
        elif style == "eaves":
            surface = roof * 0.85 * (1.0 - abs(cy) / (d / 2 + 0.1))
        else:
            surface = roof * (1.0 - abs(cx) / (w / 2))
        low, high = h + surface - 0.45, h + surface + 1.15
        add_box(bm, (cx, cy, (low + high) / 2), (0.6, 0.6, high - low))

    # Facade: shop front or door on the ground floor, a window grid above
    floor_h = h / floors
    columns = max(2, int(w / 1.65))
    xs = [(w - 0.5) * ((i + 0.5) / columns - 0.5) for i in range(columns)]
    door = rng.randrange(columns)
    for level in range(floors):
        z = level * floor_h + floor_h * 0.55
        tall = floor_h * (0.62 if level < floors - 1 else 0.5)
        if level == 0 and shop:
            add_box(bm, (0, front, 1.1), (w - 1.0, 0.3, 1.8))
            solid(bm, [(-w / 2 + 0.3, front, 2.15), (w / 2 - 0.3, front, 2.15), (w / 2 - 0.3, front - 1.1, 2.15), (-w / 2 + 0.3, front - 1.1, 2.15)],
                  [(-w / 2 + 0.3, front, 2.75), (w / 2 - 0.3, front, 2.75), (w / 2 - 0.3, front - 1.1, 2.3), (-w / 2 + 0.3, front - 1.1, 2.3)])
            continue
        for i, x in enumerate(xs):
            if level == 0 and i == door:
                add_box(bm, (x, front, 1.05), (0.9, 0.36, 2.1))
            else:
                add_box(bm, (x, front, z), (0.72, 0.24, tall))
    if style in ("flat", "eaves") and floors > 2 and rng.random() < 0.6:
        z = floor_h * rng.randrange(1, floors) + 0.15
        add_box(bm, (0, front - 0.4, z), (w * 0.62, 0.8, 0.4))
        add_box(bm, (0, front - 0.72, z + 0.45), (w * 0.62, 0.16, 0.5))
    if style in ("step", "bell", "point"):
        add_box(bm, (0, front, h + roof * 0.3), (0.62, 0.3, 0.8))

    # Rear and side windows, only where a neighbour does not hide them
    for level in range(floors):
        z = level * floor_h + floor_h * 0.55
        for x in (-w * 0.24, w * 0.24):
            add_box(bm, (x, back, z), (0.7, 0.24, floor_h * 0.5))
        for sign, blind in ((-1, blind_left), (1, blind_right)):
            if not blind and level % 2 == 0:
                add_box(bm, (sign * w / 2, rng.uniform(-0.15, 0.15) * d, z), (0.24, 0.7, floor_h * 0.5))


def place_frontage(layout):
    """Terraces facing the bus loop from both sides, with uneven widths, setbacks and alleys."""
    made = []
    for side, start in ((1, 0.0), (-1, 7.0)):  # +1 outside the loop, -1 the square side
        s = start
        while s < start + ROAD.length:
            w = rng.uniform(3.4, 6.6)
            d = rng.uniform(4.4, 6.4)
            mid = s + w / 2
            p, t = ROAD.at(mid), ROAD.tangent(mid)
            normal = Vector((-t.y, t.x, 0.0))
            if inside_loop(*(p + normal * 2.0).xy) == (side > 0):
                normal.negate()
            gap = ROAD_HALF + WALK + 0.35 + rng.choice((0.0, 0.0, 0.5, 1.4))
            centre = p + normal * (gap + d / 2)
            # The square side only closes the south and west edges; the rest stays open.
            if side < 0 and not (centre.y < -9.5 or (centre.x < -12 and centre.y < -2)):
                s += 1.2
                continue
            plot = Plot(centre.x, centre.y, w, d, math.atan2(normal.y, normal.x) - math.pi / 2)
            if layout.take(plot, 0.06):
                made.append((plot, "front", side))
                s += w + rng.choice((0.15, 0.2, 0.3, 0.3, 2.2))
            else:
                s += 0.9
    return made


def place_infill(layout, count, region, sizes, margin):
    """Back-lot houses in the leftover land, roughly aligned with the nearest street."""
    made = []
    for _ in range(20000):
        if len(made) >= count:
            break
        x, y = rng.uniform(-EDGE, EDGE), rng.uniform(-EDGE, EDGE)
        if not region(x, y):
            continue
        s = min(range(0, int(ROAD.length), 3), key=lambda k: (ROAD.at(k).xy - Vector((x, y))).length)
        t = ROAD.tangent(s)
        normal = Vector((-t.y, t.x))
        if normal.dot(Vector((x, y)) - ROAD.at(s).xy) < 0:
            normal.negate()
        angle = math.atan2(normal.y, normal.x) - math.pi / 2 + rng.choice((0.0, 0.0, math.pi / 2)) + rng.uniform(-0.14, 0.14)
        plot = Plot(x, y, rng.uniform(*sizes[0]), rng.uniform(*sizes[1]), angle)
        if layout.take(plot, margin):
            made.append((plot, "back", 1))
    return made


def build_houses(layout, bm, houses):
    styles = ["step", "step", "step", "bell", "bell", "point", "eaves", "eaves", "flat"]
    previous = None
    for plot, kind, side in houses:
        style = rng.choice([s for s in styles if s != previous])
        previous = style
        beguine = river_side(plot.x, plot.y) < 0
        if beguine:
            floors, floor_h = 2, rng.uniform(2.0, 2.3)
            style = rng.choice(("step", "point", "eaves"))
        elif kind == "front":
            floors, floor_h = rng.choice((2, 3, 3, 3, 4)), rng.uniform(2.25, 2.75)
        else:
            floors, floor_h = rng.choice((2, 2, 3)), rng.uniform(2.1, 2.5)
        # The default camera looks from the south-west, so that edge stays low.
        h = floors * floor_h * (0.86 if plot.x + plot.y < -34 else 1.0)
        blind = []
        for sign in (-1, 1):
            probe = plot.world(sign * (plot.w / 2 + 0.9), 0.0)
            blind.append(any(o is not plot and o.contains(*probe) for o in layout.plots))
        shop = kind == "front" and floors > 2 and (side < 0 or rng.random() < 0.25)
        stamp(bm, lambda local: house(local, plot.w, plot.d, h, style, floors, blind[0], blind[1], shop),
              plot.x, plot.y, plot.angle, G)


# ---------------------------------------------------------------------------
# Landmarks
# ---------------------------------------------------------------------------

def town_hall(bm):
    """Gothic town hall: steep roof, six slender turrets, three tiers of pointed windows."""
    w, d, h = 12.0, 7.4, 9.6
    add_box(bm, (0, 0, h / 2), (w, d, h))
    gable_roof(bm, w, d, h, 6.0, ridge_along_x=True)
    add_box(bm, (0, 0, h + 0.2), (w + 0.5, d + 0.5, 0.4))
    for x in (-w / 2, w / 2):
        for y in (-d / 2, d / 2):
            turret(bm, x, y, 0, h + 3.6, 0.62, 3.4)
        turret(bm, x, 0, h + 3.4, 3.6, 0.5, 3.0)
    for y, face in ((-d / 2, -1), (d / 2, 1)):
        for i in range(7):
            x = (w - 1.6) * ((i + 0.5) / 7 - 0.5)
            for z, tall in ((0.5, 1.8), (3.7, 1.8), (6.6, 1.7)):
                if face < 0 and i == 3 and z < 1:
                    add_box(bm, (x, y, 1.3), (1.2, 0.5, 2.6))
                    continue
                pointed_window(bm, x, y, z, 0.72, tall)
        for i in range(8):
            x = (w - 1.6) * (i / 7 - 0.5)
            add_box(bm, (x, y + face * 0.2, h / 2), (0.4, 0.45, h))
            add_cone(bm, (x, y + face * 0.2, h + 0.75), 0.3, 0.04, 1.1, segments=4)
        for row, count in ((0.28, 5), (0.6, 3)):
            for i in range(count):
                x = (w - 3.6) * ((i + 0.5) / count - 0.5)
                dy = y * (1.0 - row)
                add_box(bm, (x, dy, h + 6.0 * row), (0.8, 0.8, 0.9))
                add_pitched_prism(bm, x, dy, h + 6.0 * row + 0.45, 1.0, 1.0, 0.7)
    for i, depth in enumerate((1.5, 1.0, 0.5)):
        add_box(bm, (0, -d / 2 - depth / 2, 0.15 + i * 0.22), (3.2 - i * 0.5, depth, 0.3 + i * 0.1))


def church(bm):
    """Cruciform church with aisles, flying buttresses, a polygonal apse and a squat west tower."""
    nave_w, nave_d, h = 11.0, 5.6, 10.0
    add_box(bm, (1.0, 0, h / 2), (nave_w, nave_d, h))
    gable_roof(bm, nave_w, nave_d + 0.4, h, 4.8, ridge_along_x=True, x=1.0)
    add_box(bm, (2.4, 0, h / 2), (4.2, 11.2, h))
    gable_roof(bm, 4.6, 11.2, h, 4.0, x=2.4)
    add_cylinder(bm, (6.5, 0, h * 0.46), nave_d / 2, h * 0.92, segments=10)
    add_cone(bm, (6.5, 0, h * 0.92 + 1.9), nave_d / 2 + 0.25, 0.1, 3.8, segments=10)
    for face in (-1, 1):
        aisle_y = face * (nave_d / 2 + 0.9)
        for x0, x1 in ((-4.5, 0.3), (4.5, 6.5)):
            add_box(bm, ((x0 + x1) / 2, aisle_y, 2.4), (x1 - x0, 1.8, 4.8))
            inner, outer = face * nave_d / 2, face * (nave_d / 2 + 1.8)
            solid(bm, [(x0, inner, 4.8), (x1, inner, 4.8), (x1, outer, 4.8), (x0, outer, 4.8)],
                  [(x0, inner, 6.4), (x1, inner, 6.4), (x1, outer, 4.9), (x0, outer, 4.9)])
        for x in (-4.3, -2.7, -1.1, 0.4, 4.7, 6.3):
            outer = face * (nave_d / 2 + 2.05)
            add_box(bm, (x, outer, 3.0), (0.5, 0.55, 6.0))
            add_cone(bm, (x, outer, 6.7), 0.4, 0.04, 1.4, segments=4)
            add_strut(bm, (x, outer, 6.0), (x, face * nave_d / 2, 8.4), thickness=0.4)
        for x in (-3.5, -1.9, -0.35, 5.5):
            pointed_window(bm, x, face * (nave_d / 2 + 1.8), 1.0, 0.8, 2.4)
            pointed_window(bm, x, face * nave_d / 2, 7.2, 0.7, 1.5)
        pointed_window(bm, 2.4, face * 5.6, 1.2, 2.0, 5.4)
        for x in (0.45, 4.35):
            turret(bm, x, face * 5.5, 0, h + 0.4, 0.45, 2.2, sides=6)
    # West tower
    tx, size, th = -6.9, 4.8, 17.0
    add_box(bm, (tx, 0, th / 2), (size, size, th))
    for z in (6.0, 11.6, th):
        add_box(bm, (tx, 0, z), (size + 0.5, size + 0.5, 0.45))
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_box(bm, (tx + sx * size / 2, sy * size / 2, th * 0.4), (0.8, 0.8, th * 0.8))
            turret(bm, tx + sx * size / 2, sy * size / 2, th, 1.4, 0.4, 2.0, sides=6)
    for x in (-0.9, 0.9):
        pointed_window(bm, tx - size / 2, x, 12.6, 0.8, 2.6, along_x=False)
    for face in (-1, 1):
        for x in (-0.9, 0.9):
            pointed_window(bm, tx + x, face * size / 2, 12.6, 0.8, 2.6)
        pointed_window(bm, tx, face * size / 2, 7.0, 1.4, 2.8)
    pointed_window(bm, tx - size / 2, 0, 0.3, 2.0, 3.4, along_x=False)
    add_cylinder(bm, (tx, 0, th + 0.9), 1.7, 1.8, segments=8)
    add_cone(bm, (tx, 0, th + 2.9), 1.85, 0.1, 2.2, segments=8)


def library(bm):
    """University library: arcaded wing, stepped gables and the carillon tower that dominates the town."""
    w, d, h = 21.0, 6.0, 9.0
    add_box(bm, (0, 0.4, h / 2), (w, d, h))
    gable_roof(bm, w, d + 0.3, h, 4.4, ridge_along_x=True, y=0.4)
    front = -d / 2 + 0.4
    for i in range(10):
        x = (w - 1.0) * (i / 9 - 0.5)
        if abs(x) < 3.4:
            continue
        add_cylinder(bm, (x, front - 1.1, 1.5), 0.32, 3.0, segments=8)
    for sx in (-1, 1):
        add_box(bm, (sx * 6.9, front - 0.65, 3.25), (7.4, 1.35, 0.55))
        gx = sx * 6.9
        for step, width in enumerate((5.0, 3.9, 2.8, 1.7, 0.7)):
            add_box(bm, (gx, front + 0.25, h + 0.45 + step * 0.85), (width, 0.5, 0.9))
        pointed_window(bm, gx, front, h + 0.4, 1.0, 1.4)
        for step in range(5):
            add_box(bm, (sx * (w / 2 - 0.2), 0.4, h + 0.4 + step * 0.85), (0.5, d * (1.0 - step * 0.2), 0.9))
        for x in (4.3, 6.9, 9.4):
            pointed_window(bm, sx * x, front, 4.4, 1.1, 2.6)
            add_box(bm, (sx * x, front, 1.35), (1.1, 0.3, 2.2))
        for y in (-1.2, 1.6):
            pointed_window(bm, sx * w / 2, y, 4.4, 1.0, 2.6, along_x=False)
    for x in (-8.4, -5.0, -1.8, 1.8, 5.0, 8.4):
        pointed_window(bm, x, d / 2 + 0.4, 1.2, 1.1, 2.4)
        pointed_window(bm, x, d / 2 + 0.4, 5.2, 1.1, 2.2)
    # Tower
    ty, size, shaft = -1.6, 5.4, 22.0
    add_box(bm, (0, ty, shaft / 2), (size, size, shaft))
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_box(bm, (sx * size / 2, ty + sy * size / 2, shaft * 0.46), (0.75, 0.75, shaft * 0.92))
            turret(bm, sx * (size / 2 - 0.1), ty + sy * (size / 2 - 0.1), shaft, 2.2, 0.42, 2.2, sides=6)
    for z in (10.2, 16.0, shaft):
        add_box(bm, (0, ty, z), (size + 0.55, size + 0.55, 0.5))
    pointed_window(bm, 0, ty - size / 2, 0.3, 2.2, 4.0)
    for x in (-1.2, 1.2):
        pointed_window(bm, x, ty - size / 2, 11.2, 0.9, 3.0)
        pointed_window(bm, x, ty - size / 2, 17.0, 0.9, 3.2)
        pointed_window(bm, x, ty + size / 2, 17.0, 0.9, 3.2)
        for sx in (-1, 1):
            pointed_window(bm, sx * size / 2, ty + x, 17.0, 0.9, 3.2, along_x=False)
    add_box(bm, (0, ty, shaft + 1.6), (4.0, 4.0, 3.0))
    for dx, dy, rot in ((0, -2.05, (math.pi / 2, 0, 0)), (0, 2.05, (math.pi / 2, 0, 0)), (-2.05, 0, (0, math.pi / 2, 0)), (2.05, 0, (0, math.pi / 2, 0))):
        add_cylinder(bm, (dx, ty + dy, shaft + 1.7), 1.05, 0.25, segments=14, rot=rot)
    add_cylinder(bm, (0, ty, shaft + 3.35), 2.35, 0.5, segments=8)
    for k in range(8):
        a = k * math.tau / 8
        add_box(bm, (1.75 * math.cos(a), ty + 1.75 * math.sin(a), shaft + 4.9), (0.45, 0.45, 2.6), rot_z=a)
    add_cylinder(bm, (0, ty, shaft + 4.9), 0.9, 2.6, segments=8)
    add_cylinder(bm, (0, ty, shaft + 6.4), 2.2, 0.45, segments=8)
    add_cone(bm, (0, ty, shaft + 7.6), 1.9, 0.9, 2.0, segments=8)
    add_cylinder(bm, (0, ty, shaft + 9.1), 0.75, 1.0, segments=8)
    add_cone(bm, (0, ty, shaft + 11.1), 0.95, 0.05, 3.0, segments=8)
    add_cylinder(bm, (0, ty, shaft + 13.0), 0.2, 1.0, segments=6)


def chapel(bm):
    add_box(bm, (0, 0, 2.2), (6.0, 3.6, 4.4))
    gable_roof(bm, 6.0, 3.9, 4.4, 2.4, ridge_along_x=True)
    add_box(bm, (-2.6, 0, 6.2), (1.5, 1.5, 3.0))
    add_cone(bm, (-2.6, 0, 9.2), 1.1, 0.05, 3.0, segments=8)
    for x in (-1.0, 0.7, 2.2):
        for face in (-1.8, 1.8):
            pointed_window(bm, x, face, 1.2, 0.6, 1.7)


# ---------------------------------------------------------------------------
# Streets, river, square and greenery
# ---------------------------------------------------------------------------

def clip_to_square(points):
    """The part of an open polyline inside the terrain square, with exact end points on its edge."""
    out = []
    for a, b in zip(points, points[1:]):
        ina = max(abs(a.x), abs(a.y)) <= EDGE
        inb = max(abs(b.x), abs(b.y)) <= EDGE
        if ina and not out:
            out.append(a)
        if ina != inb:
            lo, hi = (a, b) if ina else (b, a)
            for _ in range(40):
                mid = (lo + hi) * 0.5
                lo, hi = (mid, hi) if max(abs(mid.x), abs(mid.y)) <= EDGE else (lo, mid)
            out.append(lo)
        if inb:
            out.append(b)
    return out


def bank(offset):
    pts = []
    for i, p in enumerate(RIVER.points):
        t = (RIVER.points[min(i + 1, len(RIVER.points) - 1)] - RIVER.points[max(i - 1, 0)]).normalized()
        pts.append(p + Vector((-t.y, t.x, 0.0)) * offset)
    return [(p.x, p.y) for p in clip_to_square(pts)[::2]]


def build_ground(terrain, water):
    town, corner = bank(RIVER_HALF), bank(-RIVER_HALF)
    slab(terrain, town + [(EDGE, -EDGE), (EDGE, EDGE), (-EDGE, EDGE)], 0.0, G)
    slab(terrain, corner + [(-EDGE, -EDGE)], 0.0, G)
    slab(water, town + list(reversed(corner)), 0.0, WATER_Z)
    # Raised pavements along both kerbs of the bus loop
    step = ROAD.length / 110
    for side in (-1, 1):
        for i in range(110):
            ring = []
            for s, off in ((i * step, ROAD_HALF), ((i + 1) * step, ROAD_HALF), ((i + 1) * step, ROAD_HALF + WALK), (i * step, ROAD_HALF + WALK)):
                p, t = ROAD.at(s), ROAD.tangent(s)
                ring.append((p.x - t.y * side * off, p.y + t.x * side * off))
            slab(terrain, ring, G - 0.02, G + 0.2)


def footbridge(layout, bm, at):
    """Arched bridge across the river; the deck clears the boat by at least 0.4 m."""
    p, t = RIVER.at(at), RIVER.tangent(at)
    angle = math.atan2(t.x, -t.y)  # local X across the river
    span = 5.6

    def deck(local):
        top = lambda u: 0.2 + 2.5 * max(0.0, 1.0 - (u / span) ** 2)
        n = 14
        for i in range(n):
            u0, u1 = -span + 2 * span * i / n, -span + 2 * span * (i + 1) / n
            z0, z1 = top(u0), top(u1)
            solid(local, [(u0, -1.2, z0 - 0.45), (u1, -1.2, z1 - 0.45), (u1, 1.2, z1 - 0.45), (u0, 1.2, z0 - 0.45)],
                  [(u0, -1.2, z0), (u1, -1.2, z1), (u1, 1.2, z1), (u0, 1.2, z0)])
            for y in (-1.2, 1.2):
                solid(local, [(u0, y - 0.18, z0), (u1, y - 0.18, z1), (u1, y + 0.18, z1), (u0, y + 0.18, z0)],
                      [(u0, y - 0.18, z0 + 0.75), (u1, y - 0.18, z1 + 0.75), (u1, y + 0.18, z1 + 0.75), (u0, y + 0.18, z0 + 0.75)])
        for u in (-span, span):
            for y in (-1.2, 1.2):
                add_box(local, (u, y, 0.8), (0.6, 0.6, 1.6))

    stamp(bm, deck, p.x, p.y, angle, G)
    layout.plots.append(Plot(p.x, p.y, span * 2 + 0.8, 3.4, angle))


def fountain(layout, bm, water, x, y):
    add_cylinder(bm, (x, y, G + 0.3), 2.5, 0.6, segments=16)
    add_cylinder(water, (x, y, G + 0.66), 2.05, 0.12, segments=16)
    add_cylinder(bm, (x, y, G + 1.2), 0.55, 1.2, segments=8)
    add_cylinder(bm, (x, y, G + 2.5), 0.4, 1.4, segments=8)
    add_cylinder(bm, (x, y, G + 3.5), 0.45, 0.6, segments=10)
    add_strut(bm, (x, y, G + 2.8), (x + 0.75, y, G + 3.9), thickness=0.4)
    layout.plots.append(Plot(x, y, 5.6, 5.6))


def market_stall(bm, w):
    for x in (-w / 2 + 0.2, w / 2 - 0.2):
        for y in (-0.8, 0.8):
            add_box(bm, (x, y, 1.05), (0.4, 0.4, 2.1))
    add_box(bm, (0, -0.45, 0.55), (w - 0.3, 0.8, 1.1))
    add_pitched_prism(bm, 0, 0, 2.1, w + 0.7, 2.5, rng.uniform(0.6, 0.9), rot_z=0.0)
    for x in (-0.6, 0.5):
        add_box(bm, (x, 0.5, 0.3), (0.55, 0.55, 0.55), rot_z=rng.uniform(0, 1))


def cafe_table(bm):
    add_cylinder(bm, (0, 0, 0.85), 0.6, 0.15, segments=8)
    add_cylinder(bm, (0, 0, 1.2), 0.2, 2.4, segments=6)
    add_cone(bm, (0, 0, 2.65), 1.25, 0.1, 0.6, segments=8)






# ---------------------------------------------------------------------------
# Vehicles (local frame: forward +X, wheels touching z = 0)
# ---------------------------------------------------------------------------



def bus(bm):
    length, half = 7.6, 1.2
    add_box(bm, (0, 0, 1.05), (length, half * 2, 0.95), bevel=0.18)
    add_box(bm, (-0.05, 0, 1.95), (length - 0.35, half * 2 - 0.24, 0.9))
    add_box(bm, (0, 0, 2.63), (length - 0.1, half * 2, 0.5), bevel=0.2)
    for x in (-3.45, -2.3, -1.15, 0.0, 1.15, 2.3, 3.4):
        for y in (-half + 0.06, half - 0.06):
            add_box(bm, (x, y, 1.95), (0.22, 0.14, 0.92))
    for y in (-half + 0.06, half - 0.06):
        add_box(bm, (length / 2 - 0.22, y, 1.95), (0.3, 0.14, 0.92))
    for x in (3.1, -0.3):  # doors on the kerb side, clear of the wheels
        add_box(bm, (x, -half - 0.04, 1.4), (1.0, 0.14, 1.85), bevel=0.04)
        add_box(bm, (x, -half - 0.12, 1.4), (0.1, 0.08, 1.7))
    for x in (-2.5, 1.95):
        for y in (-half + 0.12, half - 0.12):
            wheel(bm, x, y, 0.52)
        add_box(bm, (x, 0, 1.05), (1.35, half * 2 + 0.1, 0.18))  # wheel-arch brow
    add_box(bm, (-1.5, 0, 3.05), (2.4, 1.5, 0.35), bevel=0.1)  # roof battery pack
    add_box(bm, (1.5, 0, 3.0), (1.3, 1.2, 0.28), bevel=0.08)   # air conditioning
    add_box(bm, (length / 2 - 0.02, 0, 2.55), (0.14, 1.5, 0.32))  # destination board
    for x in (length / 2, -length / 2):
        add_box(bm, (x, 0, 0.72), (0.28, half * 2 - 0.2, 0.28), bevel=0.08)
        for y in (-0.8, 0.8):
            add_box(bm, (x, y, 1.02), (0.16, 0.4, 0.22))
    for y in (-half - 0.28, half + 0.28):
        add_box(bm, (length / 2 - 0.1, y, 2.15), (0.16, 0.3, 0.55))


def van(bm):
    half = 1.0
    add_box(bm, (-0.7, 0, 1.45), (2.7, half * 2, 1.75), bevel=0.14)
    add_box(bm, (1.2, 0, 0.9), (1.2, half * 2 - 0.1, 0.75), bevel=0.14)
    solid(bm, [(0.65, -0.9, 1.27), (1.65, -0.9, 1.27), (1.65, 0.9, 1.27), (0.65, 0.9, 1.27)],
          [(0.65, -0.82, 2.2), (1.2, -0.82, 2.15), (1.2, 0.82, 2.15), (0.65, 0.82, 2.2)])
    add_box(bm, (1.75, 0, 0.55), (0.3, 1.8, 0.25), bevel=0.06)
    add_box(bm, (-2.08, 0, 1.45), (0.1, 0.12, 1.5))
    for y in (-0.6, 0.6):
        add_box(bm, (1.82, y, 0.95), (0.12, 0.34, 0.2))
        for x in (-1.35, 1.15):
            wheel(bm, x, math.copysign(half - 0.1, y), 0.42)
    for y in (-1.2, 1.2):
        add_box(bm, (1.25, y, 1.65), (0.16, 0.28, 0.42))
    for x in (-1.4, -0.2):
        add_box(bm, (x, 0, 2.38), (0.35, half * 2 - 0.2, 0.14))  # roof rack bars


def boat(bm):
    hull = [(-2.7, -0.95), (1.4, -1.05), (2.5, -0.6), (3.1, 0.0), (2.5, 0.6), (1.4, 1.05), (-2.7, 0.95)]
    solid(bm, [(x * 0.92, y * 0.72, 0.0) for x, y in hull], [(x, y, 0.55) for x, y in hull])
    for (x0, y0), (x1, y1) in zip(hull, hull[1:] + hull[:1]):
        add_strut(bm, (x0, y0, 0.66), (x1, y1, 0.66), thickness=0.18)
    add_box(bm, (-0.7, 0, 0.95), (2.2, 1.45, 0.8), bevel=0.1)
    for x in (-1.45, -0.75, -0.05):
        for y in (-0.74, 0.74):
            add_box(bm, (x, y, 1.05), (0.42, 0.1, 0.36))
    add_box(bm, (-0.75, 0, 1.45), (2.55, 1.7, 0.16), bevel=0.05)
    for x in (1.0, 1.75):
        add_box(bm, (x, 0, 0.72), (0.34, 1.3, 0.28))
    add_box(bm, (-2.75, 0, 0.55), (0.4, 0.5, 0.65), bevel=0.1)
    add_cylinder(bm, (0.2, 0, 1.75), 0.2, 0.5, segments=6)






# ---------------------------------------------------------------------------
# Assembly and checks
# ---------------------------------------------------------------------------


def build():
    rng.seed(SEED)
    sector = Sector("BE")
    layout = Layout([(ROAD, ROAD_HALF + WALK), (RIVER, RIVER_HALF + 0.7)])
    ground, water, trees = sector.part("Terrain_BE_Plaza"), sector.part("Water_BE_Dijle"), sector.part("Terrain_BE_Trees")
    houses_bm, props = sector.part("Struct_BE_Gables"), sector.part("Struct_BE_Square")
    bridges = sector.part("Util_BE_Bridges")

    build_ground(ground, water)

    # Landmarks take their plots first. The library faces south over the town from the north edge.
    hall = layout.reserve(Plot(-10.6, 3.0, 13.4, 8.4, math.pi / 2), "town hall")
    stamp(sector.part("Landmark_BE_TownHall"), town_hall, hall.x, hall.y, hall.angle, G)
    # The church is cross-shaped: reserve the nave and the transept separately.
    church_x, church_y = 6.4, 5.6
    layout.reserve(Plot(church_x - 0.2, church_y, 19.2, 10.0), "church nave")
    for sign in (-1, 1):
        layout.plots.append(Plot(church_x + 2.4, church_y + sign * 5.5, 5.0, 1.0))
    stamp(sector.part("Landmark_BE_Church"), church, church_x, church_y, 0.0, G)
    tower = layout.reserve(Plot(9.5, 28.6, 22.0, 8.8), "library")
    stamp(sector.part("Landmark_BE_Belfry"), library, tower.x, tower.y + 0.9, 0.0, G)

    footbridge(layout, bridges, RIVER.length * 0.43)
    footbridge(layout, bridges, RIVER.length * 0.60)

    for x, y in ((-28.0, -27.0), (-29.0, -25.0), (-25.0, -29.5), (-30.0, -29.0), (-27.0, -30.0)):
        plot = Plot(x, y, 6.6, 4.2, -0.75)
        if river_side(x, y) < 0 and layout.take(plot, 0.4):
            stamp(houses_bm, chapel, plot.x, plot.y, plot.angle, G)
            break

    # The square: fountain, market and open paving
    fountain(layout, props, water, 3.5, -7.8)
    for x, y, a in ((9.4, -6.0, 0.1), (13.8, -5.4, -0.15), (10.6, -10.2, 0.05), (15.4, -9.6, 0.35), (-3.6, -4.2, 1.45), (-2.8, -9.4, 1.7)):
        if layout.take(Plot(x, y, 3.4, 2.6, a), 0.1):
            stamp(props, lambda local: market_stall(local, rng.uniform(2.4, 3.0)), x, y, a, G)

    houses = place_frontage(layout)
    houses += place_infill(layout, 7, lambda x, y: river_side(x, y) < 0, ((3.0, 4.2), (3.2, 4.2)), 0.5)
    houses += place_infill(layout, max(0, 56 - len(houses)), lambda x, y: river_side(x, y) > 0 and not inside_loop(x, y),
                           ((3.0, 5.2), (3.2, 5.0)), 0.4)

    square = lambda x, y: inside_loop(x, y) and y < -1
    layout.scatter(rng, 8, 2.4, lambda x, y, a: stamp(props, cafe_table, x, y, a, G), square, 0.15)
    build_houses(layout, houses_bm, houses)

    kinds = ("round", "round", "conifer", "poplar")
    layout.scatter(rng, 22, 1.7, lambda x, y, a: tree(trees, rng, x, y, G, "poplar" if rng.random() < 0.6 else "round"),
                   lambda x, y: 3.9 < RIVER.distance(x, y) < 6.4, 0.05)
    layout.scatter(rng, 34, 2.2, lambda x, y, a: tree(trees, rng, x, y, G, rng.choice(kinds)),
                   lambda x, y: not inside_loop(x, y), 0.15)
    layout.scatter(rng, 6, 2.4, lambda x, y, a: tree(trees, rng, x, y, G, "round"), inside_loop, 0.2)

    sector.vehicle("Anim_BE_Bus", bus, follow(ROAD, 0.0, ROAD.length, 2.45, G + 0.02))
    sector.vehicle("Anim_BE_Van", van, follow(ROAD, ROAD.length * 0.5, ROAD.length, 1.25, G + 0.02))
    sector.vehicle("Anim_BE_Boat", boat, follow(RIVER, 1.0, RIVER.length - 2.0, 2.0, WATER_Z + 0.02))

    note("NOTE_04 // BE: Anim_BE_Bus/Van run the loop, Boat the river; keep buildings off both lanes")
    return sector.finish("Callout_BELFRY_SPIRE", (tower.x, tower.y - 0.7, G + 18.0), (7.6, 7.6, 36.0))
