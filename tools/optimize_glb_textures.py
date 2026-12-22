"""
STELLALAB.DEV - per-texture WebP pass for exported .glb files.
The Blender glTF exporter only has one global image quality, so this runs right after an export (see the export:* npm scripts)
and re-encodes the embedded images by name. Geometry, materials and nodes are left untouched.
Lossy: run it once per fresh export, never twice on the same file. Needs system Python with Pillow.
Usage: python tools/optimize_glb_textures.py spectrum|robotic
"""

import io
import json
import os
import struct
import sys

from PIL import Image

MODELS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "models")
# Kept exactly as exported: wood grain (close-up softness was rejected in review) and the colour-accurate chart.
SPECTRUM_KEEP = ("colorchecker", "WoodScan", "VeneerScan", "ParquetScan")


# Each rule returns (longest side in px, WebP quality), or None to keep the image.
def spectrum_rule(name):
    if any(key.lower() in name.lower() for key in SPECTRUM_KEEP):
        return None
    if "WallScan" in name:
        return (2048, 78)
    if "Weave" in name:
        return (1026, 80)
    return (1024, 78)


def workcell_rule(name):
    return (4096, 75) if "Ruler" in name else None


def arm_rule(name):
    return (1024, 80)


TARGETS = {
    "spectrum": [("spectrum/still_life.glb", spectrum_rule)],
    "robotic": [("robotic/workcell.glb", workcell_rule), ("robotic/robotic_arm.glb", arm_rule)],
}


def repack_glb(path, rule_fn):
    old_mb = os.path.getsize(path) / 1048576.0
    data = open(path, "rb").read()
    magic, version, total_len = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF" and version == 2
    jlen, jtype = struct.unpack_from("<II", data, 12)
    assert jtype == 0x4E4F534A  # JSON
    doc = json.loads(data[20 : 20 + jlen])
    bin_header_off = 20 + jlen
    blen, btype = struct.unpack_from("<II", data, bin_header_off)
    assert btype == 0x004E4942  # BIN
    bin_data = data[bin_header_off + 8 : bin_header_off + 8 + blen]

    bvs = doc["bufferViews"]
    img_bv_map = {im["bufferView"]: im for im in doc.get("images", []) if "bufferView" in im}

    # Rebuild BIN chunk preserving every non-image bufferView intact and 4-byte aligned.
    new_bin = bytearray()
    for bv_idx, bv in enumerate(bvs):
        old_off = bv.get("byteOffset", 0)
        old_len = bv["byteLength"]
        chunk = bin_data[old_off : old_off + old_len]

        if bv_idx in img_bv_map:
            im = img_bv_map[bv_idx]
            name = im.get("name", "")
            pil = Image.open(io.BytesIO(chunk))
            rule = rule_fn(name)
            if rule:
                max_dim, q = rule
                w, h = pil.size
                if max(w, h) > max_dim:
                    k = max_dim / max(w, h)
                    pil = pil.resize((max(1, round(w * k)), max(1, round(h * k))), Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                pil.save(buf, format="WEBP", quality=q, method=6)
                chunk = buf.getvalue()
                im["mimeType"] = "image/webp"

        # 4-byte align start offset
        pad = (-len(new_bin)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)
        bv["byteOffset"] = len(new_bin)
        bv["byteLength"] = len(chunk)
        new_bin.extend(chunk)

    # 4-byte align end of BIN chunk
    bin_pad = (-len(new_bin)) % 4
    if bin_pad:
        new_bin.extend(b"\x00" * bin_pad)

    doc["buffers"][0]["byteLength"] = len(new_bin)
    new_json = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    json_pad = (-len(new_json)) % 4
    if json_pad:
        new_json += b" " * json_pad

    total = 12 + 8 + len(new_json) + 8 + len(new_bin)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(new_json), b"JSON"))
        f.write(new_json)
        f.write(struct.pack("<I4s", len(new_bin), b"BIN\x00"))
        f.write(new_bin)
    new_mb = os.path.getsize(path) / 1048576.0
    print(f"  {os.path.basename(path)}: {old_mb:.2f} MiB -> {new_mb:.2f} MiB")


if __name__ == "__main__":
    for rel, rule in TARGETS[sys.argv[1]]:
        repack_glb(os.path.join(MODELS, rel), rule)
