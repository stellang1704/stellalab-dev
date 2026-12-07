"""
Surface detail for the Spectrum still life: tileable maps made with numpy, plus the node setup.
The maps carry no hue: normals, grey roughness and a grey albedo modulation (grain, veins, pores). The hue of every
material stays in its plain colour factor, which the spectral model replaces at runtime. The colour factor is divided by
the mean of the grey map, so the average colour of a surface is the colour the model computes.
Images are written next to the .blend as PNG and embedded by the glTF exporter.
"""

import os

import bpy
import numpy as np

RNG_SEED = 20261206


def fbm(n, beta, seed, low=1):
    """Tileable noise with a 1/f^beta spectrum, zero mean and unit deviation (built in the Fourier domain, so it wraps)."""
    rng = np.random.default_rng(seed)
    f = np.fft.fftfreq(n)[:, None] ** 2 + np.fft.fftfreq(n)[None, :] ** 2
    amp = np.where(f > 0, np.maximum(np.sqrt(f), low / n) ** -beta, 0.0)
    field = np.fft.ifft2(amp * np.exp(2j * np.pi * rng.random((n, n)))).real
    return (field - field.mean()) / field.std()


def band(n, seed, lo, hi, stretch=1.0):
    """Tileable noise with energy only between lo and hi cycles per tile. stretch > 1 elongates the features along x (wood fibres)."""
    rng = np.random.default_rng(seed)
    ky = np.fft.fftfreq(n)[:, None] * n
    kx = np.fft.fftfreq(n)[None, :] * n * stretch
    amp = ((np.hypot(kx, ky) >= lo) & (np.hypot(kx, ky) <= hi)).astype(float)
    field = np.fft.ifft2(amp * np.exp(2j * np.pi * rng.random((n, n)))).real
    return field / field.std()


def worley(n, cells, seed):
    """Tileable distance to the nearest jittered point, scaled to 0..1 (dimples of a citrus peel)."""
    rng = np.random.default_rng(seed)
    pts = (np.stack(np.meshgrid(np.arange(cells), np.arange(cells), indexing="ij"), -1) + rng.random((cells, cells, 2))) / cells
    y, x = (np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n
    gy, gx = np.meshgrid(y, x, indexing="ij")
    best = np.full((n, n), 9.0)
    ci, cj = (gy * cells).astype(int), (gx * cells).astype(int)
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            p = pts[(ci + di) % cells, (cj + dj) % cells]
            py = p[..., 0] + np.floor((ci + di) / cells)
            px = p[..., 1] + np.floor((cj + dj) / cells)
            best = np.minimum(best, np.hypot(py - gy, px - gx))
    return np.clip(best * cells / 0.9, 0, 1)


def to_normal(height, strength):
    """Tangent-space normal map (OpenGL, +Y up) from a height field in 0..1, wrapping at the borders."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 0.5 * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * 0.5 * strength
    n = np.stack([-dx, dy, np.ones_like(height)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def unit(h):
    return (h - h.min()) / (h.max() - h.min())


def weave_height(n, threads=64, seed=1):
    """Plain linen weave: alternating over/under threads with uneven thickness and slubs along each thread."""
    t = np.arange(n) / n
    gy, gx = np.meshgrid(t, t, indexing="ij")
    over = (np.floor(2 * threads * gx) + np.floor(2 * threads * gy)) % 2
    warp = 0.5 + 0.5 * np.cos(2 * np.pi * threads * gx)
    weft = 0.5 + 0.5 * np.cos(2 * np.pi * threads * gy)
    slub_x = fbm(n, 1.5, seed)[0][None, :]
    slub_y = fbm(n, 1.5, seed + 1)[0][:, None]
    h = np.where(over > 0, warp * (1 + 0.18 * slub_x), weft * (1 + 0.18 * slub_y))
    h = h + 0.15 * fbm(n, 1.0, seed + 2)
    return unit(h)


def wood(n=1024, planks=5):
    """A tabletop of oak planks covering 1.25 m (one tile per table, so nothing repeats across it): every plank has its own
    growth rings, tone and offset along the grain, with a dark seam between planks. Returns (height, grey, rough)."""
    t = np.arange(n) / n
    gy = np.meshgrid(t, t, indexing="ij")[0]
    rows = np.arange(n)
    plank = np.minimum(rows * planks // n, planks - 1)
    rng = np.random.default_rng(RNG_SEED + 9)
    warp = band(n, RNG_SEED + 10, 1, 4) * 0.35 + band(n, RNG_SEED + 11, 4, 9) * 0.08
    fibres = band(n, RNG_SEED + 12, 6, 220, stretch=16)
    pores = np.clip(band(n, RNG_SEED + 13, 30, 400, stretch=25) - 1.6, 0, 1.5)
    rings = np.empty((n, n))
    shift = np.empty((n, n))
    tone = np.empty((n, n))
    for k in range(planks):
        sel = plank == k
        phase, rate = rng.random(), 7 + 7 * rng.random()
        rings[sel] = (0.5 + 0.5 * np.sin(2 * np.pi * (rate * gy[sel] + phase + np.roll(warp, int(rng.integers(n)), 1)[sel])))
        tone[sel] = 0.93 + 0.1 * rng.random()
        shift[sel] = np.roll(fibres, int(rng.integers(n)), 1)[sel]
    seam = np.clip(1.0 - np.minimum(rows % (n // planks), n // planks - 1 - rows % (n // planks)) / 2.5, 0, 1)[:, None]
    grey = (0.80 + 0.12 * rings + 0.05 * shift - 0.18 * pores) * tone * (1 - 0.5 * seam)
    height = unit(0.25 * rings + 0.35 * shift - 0.6 * pores - 1.5 * seam)
    rough = np.clip(0.52 - 0.08 * rings + 0.05 * shift + 0.15 * pores + 0.3 * seam, 0.25, 0.85)
    return height, grey, rough


def flesh(n=256, cells=14):
    """Juice vesicles of citrus flesh: plump rounded cells with thin membranes between them. Returns (height, grey, rough)."""
    d = worley(n, cells, RNG_SEED + 30)
    dome = np.clip(1.0 - d, 0, 1) ** 0.6
    membrane = np.clip((d - 0.55) / 0.3, 0, 1)
    grey = 0.97 - 0.12 * membrane + 0.03 * band(n, RNG_SEED + 31, 3, 16)
    rough = np.clip(0.22 + 0.35 * membrane, 0.1, 0.7)  # wet cells, drier membranes
    return unit(dome - 0.4 * membrane), grey, rough


def plaster(n=512):
    """Hand-trowelled plaster over 0.8 m: broad soft undulations, fine sand and a few trowel sweeps. Returns (height, grey)."""
    t = np.arange(n) / n
    gy, gx = np.meshgrid(t, t, indexing="ij")
    sweeps = 0.5 + 0.5 * np.sin(2 * np.pi * (3 * gx + 2 * gy + 0.5 * band(n, RNG_SEED + 40, 1, 3)))
    height = unit(0.5 * band(n, RNG_SEED + 41, 2, 9) + 0.25 * band(n, RNG_SEED + 42, 9, 50) + 0.25 * band(n, RNG_SEED + 43, 60, 200) + 0.2 * sweeps)
    grey = 0.93 + 0.03 * band(n, RNG_SEED + 44, 1, 4) + 0.015 * band(n, RNG_SEED + 45, 6, 30) - 0.03 * (1 - height) ** 3
    return height, grey


def sky(w=1024, h=512):
    """The view out of the window: a bright overcast sky over a row of pale blurred buildings with a few lit windows."""
    y = np.linspace(0, 1, h)[:, None]  # 0 = top
    top, low = np.array([0.86, 0.89, 0.94]), np.array([0.98, 0.98, 0.99])
    img = (top[None, None, :] * (1 - y[..., None]) + low[None, None, :] * y[..., None]) * np.ones((h, w, 1))
    rng = np.random.default_rng(RNG_SEED + 60)
    mask = np.zeros((h, w))
    x = 0
    while x < w:  # a skyline of blocks of different height, taller towards the bottom of the picture
        bw = int(rng.integers(60, 170))
        top_y = int(h * rng.uniform(0.28, 0.62))
        mask[top_y:, x:x + bw] = rng.uniform(0.45, 1.0)
        for wy in range(top_y + 14, h - 10, 26):  # window rows
            for wx in range(x + 8, x + bw - 14, 22):
                mask[wy:wy + 10, wx:wx + 10] *= 0.55 if rng.random() < 0.6 else 1.0
        x += bw + int(rng.integers(0, 14))
    k = np.fft.fftfreq(w)[None, :] ** 2 + np.fft.fftfreq(h)[:, None] ** 2
    soft = np.fft.ifft2(np.fft.fft2(mask) * np.exp(-k * (2 * np.pi * 7) ** 2 / 2)).real  # gaussian blur, the buildings are out of focus
    tone = np.array([0.74, 0.77, 0.82])
    return np.clip(img * (1 - 0.55 * soft[..., None]) + tone * 0.55 * soft[..., None], 0, 1)


def marble_tile(n=1024, tiles=2, grout_px=5):
    """Polished marble in tiles x tiles slabs separated by grout. Each slab shows a different part of the vein field."""
    warp = band(n, RNG_SEED + 20, 1, 5) * 0.5 + band(n, RNG_SEED + 21, 5, 14) * 0.12
    t = np.arange(n) / n
    gy, gx = np.meshgrid(t, t, indexing="ij")
    ridge = 1.0 - np.abs(np.sin(np.pi * (2 * gx + 1.3 * gy + warp)))
    veins = 0.6 * np.clip(ridge, 0, 1) ** 24 + 0.35 * np.clip(1.0 - np.abs(np.sin(np.pi * (3 * gy - 1.1 * gx + 1.6 * warp))), 0, 1) ** 20
    veins = np.clip(veins, 0, 1)
    grey = 0.90 - 0.30 * veins + 0.035 * band(n, RNG_SEED + 22, 2, 10) + 0.015 * band(n, RNG_SEED + 23, 40, 140)
    size = n // tiles
    out = np.empty_like(grey)
    veins_out = np.empty_like(veins)
    for i in range(tiles):
        for j in range(tiles):
            shift = (97 * (i * tiles + j), 211 * (i + 2 * j))
            s = (slice(i * size, (i + 1) * size), slice(j * size, (j + 1) * size))
            out[s] = np.roll(grey, shift, (0, 1))[s]
            veins_out[s] = np.roll(veins, shift, (0, 1))[s]
    pos = np.arange(n) % size
    dist = np.minimum(pos, size - 1 - pos)  # pixels to the nearest slab edge
    edge = np.minimum(dist[:, None], dist[None, :])
    groove = np.clip(1.0 - edge / grout_px, 0, 1) ** 0.7
    grey = out * (1 - groove) + 0.42 * groove
    height = unit(1.0 - groove + 0.02 * band(n, RNG_SEED + 24, 40, 140))
    rough = np.clip(0.16 + 0.10 * veins_out + 0.06 * band(n, RNG_SEED + 25, 6, 40), 0.08, 0.9) * (1 - groove) + 0.9 * groove
    return height, grey, rough


def save(name, rgb, out_dir, colour=False):
    h, w = rgb.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    rgba = np.concatenate([rgb, np.ones((h, w, 1))], -1).astype(np.float32)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = os.path.join(out_dir, f"{name}.png")
    img.file_format = "PNG"
    img.save()
    img.pack()
    return img


def grey3(a):
    return np.repeat(np.clip(a, 0, 1)[..., None], 3, -1)


SCAN_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets_src", "spectrum", "scans")
# material role: (Poly Haven asset id, CC0). Photographed PBR scans: only their structure is used, the hue is dropped.
SCANS = {"stone": "concrete_floor_worn_001", "weave": "rough_linen", "wall": "beige_wall_001", "wood": "wood_table_001", "cover": "book_pattern", "parquet": "wood_floor", "rug": "wool_boucle", "veneer": "walnut_veneer"}


def read_scan(asset, kind, folder=None):
    folder = folder or SCAN_DIR
    path = next((os.path.join(folder, f) for f in sorted(os.listdir(folder)) if f.startswith(f"{asset}_{kind}")), None)
    if path is None:
        return None
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = "sRGB" if kind == "diff" else "Non-Color"
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[..., :3].astype(np.float64)


def scan_images(out_dir):
    """Grey albedo (luminance of the photographed diffuse, scaled so its 99.5th percentile is 1), normal and roughness for every scan role."""
    images, means = {}, {}
    for role, asset in SCANS.items():
        diffuse, normal, rough = (read_scan(asset, k) for k in ("diff", "nor", "rough"))
        if diffuse is None:
            continue
        y = diffuse @ np.array([0.2126, 0.7152, 0.0722])
        y = np.clip(y / np.percentile(y, 99.5), 0, 1)
        images[role + "_a"] = save(f"T_{role.title()}Scan_A", grey3(y), out_dir, colour=True)
        means[role + "_a"] = float(y.mean())
        if normal is not None:
            images[role] = save(f"T_{role.title()}Scan_N", normal, out_dir)
        if rough is not None:
            images[role + "_r"] = save(f"T_{role.title()}Scan_R", grey3(rough[..., 0]), out_dir)
    return images, means


def surfaces(out_dir):
    """Tileable detail for the hand-made props: a normal map (micro height), a grey albedo (luminance only, the hue stays in the colour factor)
    and a roughness map for clay, pooled glaze, brushed brass, honed stone and a matte powder coat. Returns (images, means)."""
    images, means = {}, {}
    s = RNG_SEED + 100

    def put(key, height, strength, grey, rough):
        images[key] = save(f"T_{key.title()}Gen_N", to_normal(unit(height), strength), out_dir)
        images[key + "_a"] = save(f"T_{key.title()}Gen_A", grey3(grey), out_dir, colour=True)
        images[key + "_r"] = save(f"T_{key.title()}Gen_R", grey3(rough), out_dir)
        means[key + "_a"] = float(np.clip(grey, 0, 1).mean())

    n = 512
    fine_grain = band(n, s + 3, 30, 160)
    rings = np.sin(2 * np.pi * 14 * np.arange(n) / n)[:, None] * np.ones((1, n))  # faint tooling marks of a turned terracotta cone
    put("clay", 0.5 * fine_grain + 0.12 * rings + 0.25 * band(n, s + 4, 3, 12), 4.0, 0.92 + 0.012 * fine_grain + 0.02 * band(n, s + 1, 1, 5), np.clip(0.78 + 0.04 * fine_grain, 0.5, 1))
    # crackle glaze: a network of hairline cracks (distance between the two nearest points of a jittered grid)
    cells = 16
    rng = np.random.default_rng(s + 30)
    pts = (np.stack(np.meshgrid(np.arange(cells), np.arange(cells), indexing="ij"), -1) + rng.random((cells, cells, 2))) / cells
    gy, gx = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n, indexing="ij")
    ci, cj = (gy * cells).astype(int), (gx * cells).astype(int)
    dists = []
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            pp = pts[(ci + di) % cells, (cj + dj) % cells]
            dists.append(np.hypot(pp[..., 0] + np.floor((ci + di) / cells) - gy, pp[..., 1] + np.floor((cj + dj) / cells) - gx))
    dists = np.sort(np.stack(dists), axis=0)
    crack = np.clip(1.0 - (dists[1] - dists[0]) * cells * 14.0, 0, 1) ** 2  # 1 on a crack line
    put("crackle", -crack + 0.15 * band(n, s + 31, 20, 90), 2.0, 0.97 - 0.05 * crack + 0.02 * band(n, s + 32, 1, 5), np.clip(0.10 + 0.25 * crack + 0.02 * band(n, s + 33, 2, 10), 0.05, 0.5))
    v_up = (1.0 - (np.arange(n) + 0.5) / n)[:, None] * np.ones((1, n))  # height along the vessel, 0 at the foot (image rows run top to bottom)
    ss = lambda e0, e1, x: np.clip((x - e0) / (e1 - e0), 0, 1) ** 2 * (3 - 2 * np.clip((x - e0) / (e1 - e0), 0, 1))  # smoothstep
    glaze_depth = 0.80 + 0.16 * ss(0.02, 0.35, v_up) - 0.07 * ss(0.85, 1.0, v_up)  # glaze pools darker at the foot and breaks thin at the lip
    drips = band(n, s + 42, 2, 60, stretch=12).T
    put("celadon", -crack * 0.8 + 0.15 * band(n, s + 31, 20, 90), 1.5, glaze_depth * (0.97 + 0.09 * band(n, s + 43, 1, 4) + 0.008 * drips - 0.10 * crack),
        np.clip(0.10 + 0.20 * crack + 0.02 * band(n, s + 33, 2, 10), 0.05, 0.5))
    # satin stoneware: iron specks in a slightly uneven glaze
    spec = np.clip(band(n, s + 34, 70, 230) - 1.5, 0, 3)
    put("speckled", 0.4 * band(n, s + 35, 4, 20) + 0.2 * spec, 2.0, (0.88 + 0.12 * ss(0.0, 0.6, v_up)) * (0.94 + 0.02 * band(n, s + 36, 1, 6)) - 0.6 * np.clip(spec, 0, 1), np.clip(0.34 + 0.05 * band(n, s + 37, 2, 8), 0.2, 0.6))
    # gloss glaze: almost flawless, a trace of orange peel
    put("gloss", 0.3 * band(n, s + 38, 40, 120), 1.0, 0.96 + 0.01 * band(n, s + 39, 1, 4), np.clip(0.07 + 0.015 * band(n, s + 40, 3, 20), 0.04, 0.2))
    lines = 0.5 + 0.5 * np.sin(2 * np.pi * 60 * np.arange(n) / n)[:, None] * np.ones((1, n))  # the edges of the sheets of a book
    images["pages"] = save("T_PagesGen_N", to_normal(0.5 * lines + 0.1 * band(n, s + 41, 8, 40), 3.0), out_dir)
    images["card"] = save("T_CardGen_N", to_normal(unit(band(n, s + 44, 60, 200)), 1.0), out_dir)  # smooth catalogue stock: only fine paper fibre
    rng = np.random.default_rng(s + 60)  # glitter: every texel is a flake with its own tilt, brightness and gloss
    tilt = rng.normal(size=(256, 256, 2)) * 0.45
    flake_n = np.concatenate([tilt, np.ones((256, 256, 1))], -1)
    images["glitter"] = save("T_GlitterGen_N", flake_n / np.linalg.norm(flake_n, axis=-1, keepdims=True) * 0.5 + 0.5, out_dir)
    flake_a = np.clip(0.3 + 0.5 * rng.random((256, 256)) + 0.5 * (rng.random((256, 256)) > 0.96), 0, 1)  # a few bright flakes
    images["glitter_a"] = save("T_GlitterGen_A", grey3(flake_a), out_dir, colour=True)
    images["glitter_r"] = save("T_GlitterGen_R", grey3(0.12 + 0.28 * rng.random((256, 256))), out_dir)
    means["glitter_a"] = float(flake_a.mean())
    brush, patina = band(n, s + 9, 6, 180, stretch=28), band(n, s + 10, 1, 5)
    put("brass", brush, 1.5, 0.90 + 0.05 * patina + 0.012 * brush, np.clip(0.26 + 0.05 * patina + 0.04 * brush, 0.12, 0.45))
    m = 1024
    broad, fine, stone_speck = band(m, s + 11, 1, 5), band(m, s + 13, 80, 300), np.clip(band(m, s + 14, 100, 400) - 1.8, 0, 3)
    put("stone2", 0.5 * band(m, s + 12, 6, 24) + 0.5 * fine, 2.0, 0.92 + 0.02 * broad + 0.012 * band(m, s + 12, 6, 24) - 0.05 * stone_speck + 0.008 * fine, np.clip(0.52 + 0.05 * broad + 0.06 * fine, 0.3, 0.9))
    images["glasswave"] = save("T_Glasswave_N", to_normal(unit(0.6 * band(n, s + 20, 1, 5) + 0.3 * band(n, s + 21, 5, 14)), 1.0), out_dir)  # slight waviness of blown glass
    return images, means


def build_images(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    grain = band(256, RNG_SEED, 24, 110) + 0.6 * band(256, RNG_SEED + 1, 60, 120)
    grain = grain - 2.5 * np.clip(band(256, RNG_SEED + 5, 30, 128) - 1.8, 0, None)
    pore = worley(256, 40, RNG_SEED + 2)
    mottle = band(256, RNG_SEED + 6, 3, 14)
    wood_h, wood_a, wood_r = wood()
    floor_h, floor_a, floor_r = marble_tile()
    weave_h = weave_height(512)
    fruit_grey = 0.88 + 0.05 * mottle - 0.20 * pore ** 2
    weave_grey = 0.62 + 0.38 * weave_h
    flesh_h, flesh_a, flesh_r = flesh()
    plaster_h, wall_grey = plaster()
    images = {
        "weave": save("T_Weave_N", to_normal(weave_h, 5.0), out_dir),
        "weave_a": save("T_Weave_A", grey3(weave_grey), out_dir, colour=True),
        "peel": save("T_Peel_N", to_normal((1.0 - pore) * 0.8 + 0.04 * fbm(256, 1.2, RNG_SEED + 4), 6.0), out_dir),
        "peel_a": save("T_Peel_A", grey3(fruit_grey), out_dir, colour=True),
        "peel_r": save("T_Peel_R", grey3(np.clip(0.50 + 0.12 * pore - 0.05 * mottle, 0.3, 0.8)), out_dir),
        "grain": save("T_Grain_N", to_normal(unit(grain), 3.0), out_dir),
        "rough": save("T_Stone_R", grey3(np.clip(0.55 + 0.05 * band(256, RNG_SEED + 3, 4, 40), 0.3, 0.8)), out_dir),
        "wood": save("T_Wood_N", to_normal(wood_h, 6.0), out_dir),
        "wood_a": save("T_Wood_A", grey3(wood_a), out_dir, colour=True),
        "wood_r": save("T_Wood_R", grey3(wood_r), out_dir),
        "floor": save("T_Floor_N", to_normal(floor_h, 5.0), out_dir),
        "floor_a": save("T_Floor_A", grey3(floor_a), out_dir, colour=True),
        "floor_r": save("T_Floor_R", grey3(floor_r), out_dir),
        "wall": save("T_Plaster_N", to_normal(plaster_h, 7.0), out_dir),
        "wall_a": save("T_Wall_A", grey3(wall_grey), out_dir, colour=True),
        "flesh": save("T_Flesh_N", to_normal(flesh_h, 9.0), out_dir),
        "flesh_a": save("T_Flesh_A", grey3(flesh_a), out_dir, colour=True),
        "flesh_r": save("T_Flesh_R", grey3(flesh_r), out_dir),
        "sky": save("T_Sky_A", sky(), out_dir, colour=True),
    }
    scans, scan_means = scan_images(out_dir)
    images.update(scans)
    generated, generated_means = surfaces(out_dir)
    images.update(generated)
    means = {"weave_a": weave_grey, "peel_a": fruit_grey, "wood_a": wood_a, "floor_a": floor_a, "wall_a": wall_grey, "flesh_a": flesh_a}
    return images, {**{k: float(np.clip(v, 0, 1).mean()) for k, v in means.items()}, **scan_means, **generated_means}


def attach(mat, normal, strength, repeat=(1, 1), rough=None, albedo=None, mean=1.0, rotate=0.0):
    """Image normal map (with a UV scale) on a Principled material; optional grey roughness map (green channel) and grey albedo map.
    The albedo map multiplies the colour factor, which is raised by 1/mean so the average surface colour is unchanged."""
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    uv = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (*repeat, 1)
    mapping.inputs["Rotation"].default_value = (0, 0, rotate)
    nt.links.new(uv.outputs["UV"], mapping.inputs["Vector"])

    def image(img):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
        return tex

    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = strength
    nt.links.new(image(normal).outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    if rough is not None:
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(image(rough).outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    if albedo is not None:
        base = bsdf.inputs["Base Color"].default_value
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs["B"].default_value = (*(min(c / mean, 1.0) for c in base[:3]), 1.0)
        nt.links.new(image(albedo).outputs["Color"], mix.inputs["A"])
        nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])


# material name: (normal image, normal strength, UV repeats, roughness image or None, grey albedo image or None).
# Box and planar UVs are in metres, so a repeat of 4 means one tile per 25 cm; sphere UVs run 0..1 around the fruit.
DETAIL = {
    "Mat_Vase": ("wall", 0.9, (3.0, 3.0), "wall_r", "wall_a"),
    "Mat_Cloth_Measured": ("cover", 1.0, (4, 4), "cover_r", "cover_a"),
    "Mat_Cloth_Upsampled": ("cover", 1.0, (4, 4), "cover_r", "cover_a"),
    "Mat_Paper": ("pages", 1.0, (1.0, 55.0), None, None),
    "Mat_Card": ("card", 0.3, (8, 8), None, None),
    "Mat_Walnut": ("wood", 0.8, (14, 14), "wood_r", "wood_a"),
    "Mat_Amethyst": ("glasswave", 0.1, (8, 8), None, None),
}


def attach_model(mat, asset, out_dir, strength=1.0, folder_id=None):
    """Material of a photogrammetry prop: its own UVs, grey albedo (luminance of the diffuse), normal and roughness (rough map, or the
    green channel of an ARM map). Returns nothing; the colour factor stays the spectral albedo of the material."""
    folder = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets_src", "spectrum", "models", folder_id or asset, "textures")
    diffuse = read_scan(asset, "diff", folder)
    normal = read_scan(asset, "nor_gl", folder)
    rough = read_scan(asset, "rough", folder)
    if rough is None:
        rough = read_scan(asset, "arm", folder)
        rough = None if rough is None else rough[..., 1:2].repeat(3, -1)
    y = diffuse @ np.array([0.2126, 0.7152, 0.0722])
    y = np.clip(y / np.percentile(y, 99.5), 0, 1)
    tag = asset.replace("food_", "").replace("_01", "")
    attach(mat, save(f"T_{tag}_N", normal, out_dir), strength, (1, 1),
           save(f"T_{tag}_R", grey3(rough[..., 0]), out_dir) if rough is not None else None,
           save(f"T_{tag}_A", grey3(y), out_dir, colour=True), float(y.mean()))


def attach_sky(mat, image):
    """The window view is a light of its own: the picture drives both the base colour and the emission."""
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    uv = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1 / 3, 1 / 2, 1)  # the window sees about 1 x 1.2 m of the picture
    mapping.inputs["Location"].default_value = (0.5, 0.575, 0)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    nt.links.new(uv.outputs["UV"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    bsdf.inputs["Base Color"].default_value = (0, 0, 0, 1)  # emission only: the sun must not light the picture
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])


ROTATE = {}


def apply(out_dir):
    images, means = build_images(out_dir)
    if bpy.data.materials.get("Mat_WindowSky"):
        attach_sky(bpy.data.materials["Mat_WindowSky"], images["sky"])
    for name, (normal, strength, repeat, rough, albedo) in DETAIL.items():
        mat = bpy.data.materials.get(name)
        if mat:
            attach(mat, images[normal], strength, repeat, images[rough] if rough else None, images[albedo] if albedo else None, means.get(albedo, 1.0), ROTATE.get(name, 0.0))
