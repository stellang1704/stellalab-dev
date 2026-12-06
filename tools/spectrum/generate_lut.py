"""Jakob-Hanika (2019) sRGB reflectance LUT for the Spectrum pillar, written as raw little-endian float32.

Layout: coefficients[max component (3)][lightness scale (n)][chroma of (m+2)%3 (n)][chroma of (m+1)%3 (n)][c0, c1, c2],
with n = size; the spectrum is sigmoid(c0 l^2 + c1 l + c2) for l in nm. Generation is slow (about 5 minutes at size 16, 8x per doubling).

Usage:
  generate_lut.py <size> <out.bin>                   generate with colour-science (380-780 nm at 5 nm, D65, sRGB)
  generate_lut.py --from-coeff <in.coeff> <out.bin>  convert an existing colour-science .coeff file
"""
import sys
import time
import warnings

import numpy as np

warnings.filterwarnings("ignore")
import colour  # noqa: E402
from colour.models import RGB_COLOURSPACE_sRGB  # noqa: E402
from colour.recovery import LUT3D_Jakob2019  # noqa: E402

lut = LUT3D_Jakob2019()
start = time.time()
if sys.argv[1] == "--from-coeff":
    lut.read(sys.argv[2])
    out = sys.argv[3]
else:
    shape = colour.SpectralShape(380, 780, 5)
    cmfs = colour.MSDS_CMFS["CIE 1931 2 Degree Standard Observer"].copy().align(shape)
    d65 = colour.SDS_ILLUMINANTS["D65"].copy().align(shape)
    lut.generate(RGB_COLOURSPACE_sRGB, cmfs, d65, int(sys.argv[1]), print_callable=lambda *a, **k: None)
    out = sys.argv[2]

coefficients = np.asarray(lut.coefficients, dtype="<f4")
assert coefficients.shape == (3, lut.size, lut.size, lut.size, 3)
coefficients.tofile(out)
print(f"size {lut.size}: {coefficients.nbytes} bytes written to {out} in {time.time() - start:.0f} s")
